/**
 * Device session keys (ADR 0011 §3a, #214).
 *
 * 1. The browser generates a secp256k1 key, keeps it in IndexedDB and sends
 *    only its address: `createSessionKey` fixes the policies (MultiVault only,
 *    `deposit`/`redeem` only, receiver = the account, value ≤ the attestation
 *    deposit, 30 days, quota) and returns the `Enable` hash to approve.
 * 2. One passkey prompt signs that hash: `approveSessionKey` stores the
 *    approval. The key is installed by its first operation (enable mode,
 *    batched with the pending rows).
 * 3. Removing a device: a key never installed is revoked at once; an installed
 *    one is uninstalled by an operation signed with the passkey.
 */
import {
  ROOT_PASSKEY_NONCE_KEY,
  SESSION_KEY_TTL_SECONDS,
  sessionKeyEnableHash,
  sessionKeyPermissionId,
  stubPasskeySignature,
  uninstallSessionKeyCall,
  webAuthnChallenge,
} from "@allaboard/blockchain";
import type {
  ApproveMemberSessionKeyResponse,
  CreateMemberSessionKeyResponse,
  MemberSessionKeyListResponse,
  MemberSigningAssertion,
  RevokeMemberSessionKeyResponse,
} from "@allaboard/types";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { getAddress, type Hex } from "viem";
import { listPasskeysForUser } from "../../auth/passkey/credentials.js";
import { memberAccounts, memberSessionKeys, memberUserOperations } from "../../db/schema.js";
import { currentMemberAccount, ensureMemberAccount } from "./accounts.js";
import {
  sessionKeyPolicyOf,
  sessionKeySummary,
  type MemberSessionKeyRow,
} from "./session-key-rules.js";
import {
  buildSponsoredOperation,
  MemberSigningError,
  ownerPasskey,
  ownerWebAuthnOptions,
  storePreparedOperation,
  supersedePrepared,
  verifyOwnerAssertion,
  type MemberSigningDeps,
} from "./signing.js";

/** Keys not revoked per member account: enough for every device, not for spam. */
export const MAX_LIVE_SESSION_KEYS = 10;

export type SessionKeyDeps = MemberSigningDeps & {
  depositCapWei: bigint;
  quota: number;
};

async function accountAndOwner(deps: MemberSigningDeps, userId: string) {
  const account = await ensureMemberAccount(deps.db, userId);
  const owner = account ? ownerPasskey(await listPasskeysForUser(deps.db, userId), account) : null;
  if (!account || !owner) throw new MemberSigningError("needs_passkey", 409);
  return { account, owner };
}

async function loadKey(
  deps: MemberSigningDeps,
  userId: string,
  id: string,
): Promise<MemberSessionKeyRow> {
  const [key] = await deps.db
    .select()
    .from(memberSessionKeys)
    .where(and(eq(memberSessionKeys.id, id), eq(memberSessionKeys.userId, userId)))
    .limit(1);
  if (!key) throw new MemberSigningError("session_key_not_found", 404);
  return key;
}

export async function listSessionKeys(
  deps: Pick<MemberSigningDeps, "db" | "now">,
  userId: string,
): Promise<MemberSessionKeyListResponse> {
  const now = (deps.now ?? (() => new Date()))();
  // Keys of a previous account (its owner passkey was deleted) cannot sign or
  // be removed any more: only the current account's devices are listed.
  const account = await currentMemberAccount(deps.db, userId);
  if (!account) return { items: [] };
  const rows = await deps.db
    .select()
    .from(memberSessionKeys)
    .where(
      and(
        eq(memberSessionKeys.userId, userId),
        eq(memberSessionKeys.accountId, account.id),
        inArray(memberSessionKeys.status, ["approved", "active", "revoking"]),
      ),
    )
    .orderBy(desc(memberSessionKeys.createdAt));
  return { items: rows.map((row) => sessionKeySummary(row, now)) };
}

/**
 * Registers the browser's key (its address only) with fixed policies, and
 * returns the hash the passkey must sign to approve it.
 */
export async function createSessionKey(
  deps: SessionKeyDeps,
  userId: string,
  input: { address: string; label?: string },
): Promise<CreateMemberSessionKeyResponse> {
  const now = (deps.now ?? (() => new Date()))();
  const { db } = deps;
  const { account, owner } = await accountAndOwner(deps, userId);

  // One approval request at a time: a new one replaces any unsigned one.
  await db
    .update(memberSessionKeys)
    .set({ status: "revoked", revokedAt: now })
    .where(and(eq(memberSessionKeys.userId, userId), eq(memberSessionKeys.status, "pending_approval")));
  const [live] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(memberSessionKeys)
    .where(
      and(
        eq(memberSessionKeys.userId, userId),
        eq(memberSessionKeys.accountId, account.id),
        ne(memberSessionKeys.status, "revoked"),
      ),
    );
  if ((live?.value ?? 0) >= MAX_LIVE_SESSION_KEYS) {
    throw new MemberSigningError("session_key_limit", 429);
  }

  const sender = getAddress(account.address);
  const validUntil = new Date((Math.floor(now.getTime() / 1000) + SESSION_KEY_TTL_SECONDS) * 1000);
  const fields = {
    signerAddress: getAddress(input.address),
    depositCapWei: deps.depositCapWei.toString(),
    validUntil,
    quota: deps.quota,
  };
  const policy = sessionKeyPolicyOf(fields, account, deps.multiVaultAddress);
  const kernelNonce = await deps.chain.kernelNonce(sender);
  const enableHash = sessionKeyEnableHash(policy, deps.chainId, kernelNonce);

  const [row] = await db
    .insert(memberSessionKeys)
    .values({
      userId,
      accountId: account.id,
      ...fields,
      permissionId: sessionKeyPermissionId(policy),
      kernelNonce,
      enableHash,
      label: input.label?.trim().slice(0, 120) || null,
    })
    .returning();
  return {
    sessionKey: sessionKeySummary(row!, now),
    approval: {
      challenge: webAuthnChallenge(enableHash),
      webauthn: ownerWebAuthnOptions(deps, owner),
    },
  };
}

/** Stores the passkey's approval of the key (one prompt per device and period). */
export async function approveSessionKey(
  deps: MemberSigningDeps,
  userId: string,
  id: string,
  assertion: MemberSigningAssertion,
): Promise<ApproveMemberSessionKeyResponse> {
  const now = (deps.now ?? (() => new Date()))();
  const key = await loadKey(deps, userId, id);
  if (key.status !== "pending_approval") throw new MemberSigningError("operation_not_pending", 409);
  const { account, owner } = await accountAndOwner(deps, userId);
  if (account.id !== key.accountId) throw new MemberSigningError("operation_stale", 409);

  const enableSignature = await verifyOwnerAssertion(deps, owner, assertion, key.enableHash as Hex);
  const [row] = await deps.db
    .update(memberSessionKeys)
    .set({ status: "approved", enableSignature, approvedAt: now })
    .where(and(eq(memberSessionKeys.id, key.id), eq(memberSessionKeys.status, "pending_approval")))
    .returning();
  if (!row) throw new MemberSigningError("operation_not_pending", 409);
  return { sessionKey: sessionKeySummary(row, now) };
}

/**
 * Removes a device. Not installed on-chain yet: revoked at once (its approval
 * is deleted, so it can never be installed). Installed: returns an operation
 * that uninstalls the permission, signed with the passkey and submitted like
 * any other; the key is revoked when its receipt arrives.
 */
export async function revokeSessionKey(
  deps: MemberSigningDeps,
  userId: string,
  id: string,
): Promise<RevokeMemberSessionKeyResponse> {
  const now = (deps.now ?? (() => new Date()))();
  const { db } = deps;
  const key = await loadKey(deps, userId, id);
  if (key.status === "revoked") return { status: "revoked" };
  if (key.status === "revoking") throw new MemberSigningError("operation_not_pending", 409);

  const [accountRow] = await db
    .select()
    .from(memberAccounts)
    .where(eq(memberAccounts.id, key.accountId))
    .limit(1);
  const installed =
    accountRow ?
      key.status === "active" ||
      (await deps.chain.isPermissionInstalled(getAddress(accountRow.address), key.permissionId as Hex))
    : false;
  if (!installed && accountRow) {
    // Its enabling operation may still land: wait for the receipt.
    const [inFlight] = await db
      .select({ id: memberUserOperations.id })
      .from(memberUserOperations)
      .where(
        and(
          eq(memberUserOperations.sessionKeyId, key.id),
          eq(memberUserOperations.enablesSessionKey, true),
          inArray(memberUserOperations.status, ["submitting", "submitted"]),
        ),
      )
      .limit(1);
    if (inFlight) throw new MemberSigningError("operation_not_pending", 409);
  }
  if (!installed || !accountRow) {
    await db
      .update(memberSessionKeys)
      .set({ status: "revoked", revokedAt: now, enableSignature: null })
      .where(eq(memberSessionKeys.id, key.id));
    return { status: "revoked" };
  }

  // Only the account's current owner passkey can sign the uninstall.
  const owner = ownerPasskey(await listPasskeysForUser(db, userId), accountRow);
  if (!owner) throw new MemberSigningError("needs_passkey", 409);
  const policy = sessionKeyPolicyOf(key, accountRow, deps.multiVaultAddress);
  const call = uninstallSessionKeyCall(policy);

  await supersedePrepared(db, accountRow.id);
  const built = await buildSponsoredOperation(deps, {
    account: accountRow,
    ownerKey: owner.key,
    calls: [call],
    context: {
      account: { id: accountRow.id, address: accountRow.address },
      multiVaultAddress: deps.multiVaultAddress,
      rows: [],
      redeemShares: new Map(),
      revokeCallData: call.data,
    },
    nonceKey: ROOT_PASSKEY_NONCE_KEY,
    stubSignature: stubPasskeySignature(deps.rpId),
  });
  const operationId = await storePreparedOperation(db, {
    userId,
    accountId: accountRow.id,
    userOp: built.userOp,
    userOpHash: built.userOpHash,
    attestationIds: [],
    validUntil: built.validUntil,
    purpose: "revoke_session_key",
    sessionKeyId: key.id,
  });
  return {
    status: "ready",
    signer: "passkey",
    pending: 0,
    operation: {
      id: operationId,
      userOpHash: built.userOpHash,
      validUntil: built.validUntil.toISOString(),
      count: 0,
      challenge: webAuthnChallenge(built.userOpHash),
    },
    webauthn: ownerWebAuthnOptions(deps, owner),
  };
}
