/**
 * Signing flow of member accounts (ADR 0011 §3): the API prepares the user
 * operation, the browser signs its hash with the member's passkey, the API
 * sends it to the bundler and the outbox poller writes the receipt.
 *
 * - Pending rows ("not signed yet") are batched into one operation, one prompt.
 * - The operation is prepared before the member clicks, so Safari keeps the
 *   WebAuthn call inside the user gesture; it is reused while its sponsorship
 *   window lasts.
 * - The web app never sees the operation, only its hash: the paymaster
 *   signature stays in the API.
 */
import {
  assertionMatchesUserOp,
  base64UrlToBytes,
  encodeKernelExecute,
  encodePasskeySignature,
  memberAccountFactory,
  memberUserOperationHash,
  multiVaultDepositCall,
  multiVaultRedeemCall,
  ROOT_PASSKEY_NONCE_KEY,
  stubPasskeySignature,
  webAuthnChallenge,
  type AccountCall,
  type SponsoredUserOperation,
} from "@allaboard/blockchain";
import type {
  MemberSigningAssertion,
  PrepareMemberOperationResponse,
  SubmitMemberOperationResponse,
} from "@allaboard/types";
import { verifyAuthenticationResponse } from "@simplewebauthn/server";
import { and, asc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { getAddress, type Address, type Hex } from "viem";
import type { UserOperation } from "viem/account-abstraction";
import {
  listPasskeysForUser,
  updatePasskeyCounter,
  type StoredPasskey,
} from "../../auth/passkey/credentials.js";
import type { AppDatabase } from "../../db/client.js";
import { memberAccounts, memberAttestations, memberUserOperations } from "../../db/schema.js";
import { ensureMemberAccount, p256PasskeyKey, type MemberAccountRow } from "./accounts.js";
import type { BundlerClient } from "./bundler-client.js";
import type { BundlerMonitor } from "./bundler-monitor.js";
import { SPONSORSHIP_TTL_SECONDS, type PaymasterSigner } from "./paymaster-signer.js";
import { sponsorUserOperation, type SponsorableRow } from "./sponsorship.js";

/** One prompt signs at most this many rows; the rest go in the next one. */
export const MAX_ROWS_PER_OPERATION = 10;
/** `VerifyingPaymaster` validation, as measured in the spike; it has no postOp. */
export const PAYMASTER_VERIFICATION_GAS = 100_000n;
/** A prepared operation is reused while it has at least this long left. */
export const REUSE_MARGIN_MS = 3 * 60 * 1000;
/** Refuse to send an operation whose sponsorship ends sooner than this. */
export const SUBMIT_MARGIN_MS = 30 * 1000;
/** A submitted operation without receipt this long after its window is lost. */
export const LOST_AFTER_EXPIRY_MS = 60 * 1000;

/** Chain reads the flow needs; tests use an in-memory fake. */
export type MemberSigningChain = {
  getNonce(sender: Address, key: bigint): Promise<bigint>;
  isDeployed(address: Address): Promise<boolean>;
  isTermCreated(termId: Hex): Promise<boolean>;
  getShares(account: Address, termId: Hex, curveId: bigint): Promise<bigint>;
  balanceOf(address: Address): Promise<bigint>;
};

export type MemberSigningDeps = {
  db: AppDatabase;
  chain: MemberSigningChain;
  bundler: Pick<
    BundlerClient,
    | "estimateUserOperationGas"
    | "getUserOperationGasPrice"
    | "sendUserOperation"
    | "getUserOperationReceipt"
  >;
  paymaster: PaymasterSigner;
  monitor?: Pick<BundlerMonitor, "track">;
  chainId: number;
  multiVaultAddress: Address;
  rpId: string;
  origins: string[];
  now?: () => Date;
};

export class MemberSigningError extends Error {
  constructor(
    readonly code:
      | "operation_not_found"
      | "operation_not_pending"
      | "operation_expired"
      | "operation_stale"
      | "wrong_passkey"
      | "verification_failed"
      | "bundler_rejected",
    readonly status: number,
    message?: string,
  ) {
    super(message ?? code);
    this.name = "MemberSigningError";
  }
}

type StoredUserOp = Record<keyof Omit<SponsoredUserOperation, "factory" | "factoryData" | "paymasterData">, string> & {
  factory?: string;
  factoryData?: string;
  paymasterData: string;
};

function serializeUserOp(op: UserOperation<"0.7">): StoredUserOp {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(op)) {
    if (value === undefined || key === "signature") continue;
    out[key] = typeof value === "bigint" ? value.toString() : String(value);
  }
  return out as StoredUserOp;
}

const BIGINT_FIELDS = [
  "nonce",
  "callGasLimit",
  "verificationGasLimit",
  "preVerificationGas",
  "maxFeePerGas",
  "maxPriorityFeePerGas",
  "paymasterVerificationGasLimit",
  "paymasterPostOpGasLimit",
] as const;

function deserializeUserOp(stored: StoredUserOp, signature: Hex): UserOperation<"0.7"> {
  const op: Record<string, unknown> = { ...stored, signature };
  for (const key of BIGINT_FIELDS) op[key] = BigInt(stored[key]);
  return op as UserOperation<"0.7">;
}

function ownerPasskey(passkeys: StoredPasskey[], account: MemberAccountRow) {
  const passkey = passkeys.find((row) => row.id === account.ownerCredentialId);
  const key = passkey ? p256PasskeyKey(passkey) : null;
  return passkey && key ? { passkey, key } : null;
}

async function pendingCount(db: AppDatabase, userId: string): Promise<number> {
  const [row] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(memberAttestations)
    .where(and(eq(memberAttestations.userId, userId), eq(memberAttestations.status, "pending")));
  return row?.value ?? 0;
}

/**
 * Pending rows this account can sign now, in creation order: terms created
 * on-chain, deposits the sponsored balance covers, redeems with shares.
 */
async function selectRows(
  deps: MemberSigningDeps,
  account: MemberAccountRow,
): Promise<{ rows: SponsorableRow[]; calls: AccountCall[]; redeemShares: Map<string, bigint> }> {
  const candidates = await deps.db
    .select()
    .from(memberAttestations)
    .where(
      and(
        eq(memberAttestations.userId, account.userId),
        eq(memberAttestations.status, "pending"),
      ),
    )
    .orderBy(asc(memberAttestations.createdAt))
    .limit(MAX_ROWS_PER_OPERATION * 5);

  const address = getAddress(account.address);
  const created = new Map<string, boolean>();
  let balance: bigint | null = null;
  let spent = 0n;
  const rows: SponsorableRow[] = [];
  const calls: AccountCall[] = [];
  const redeemShares = new Map<string, bigint>();

  for (const row of candidates) {
    if (rows.length >= MAX_ROWS_PER_OPERATION) break;
    // Deposits signed by a previous account cannot be redeemed by this one.
    if (row.accountId && row.accountId !== account.id) continue;
    const termId = row.termId as Hex;
    if (!created.has(termId)) created.set(termId, await deps.chain.isTermCreated(termId));
    // The operator has not created the term yet (ADR 0011 §2): wait.
    if (!created.get(termId)) continue;
    const position = {
      multiVault: deps.multiVaultAddress,
      receiver: address,
      termId,
      curveId: BigInt(row.curveId),
    };
    if (row.action === "deposit") {
      const assets = BigInt(row.assetsWei ?? "0");
      balance ??= await deps.chain.balanceOf(address);
      // The operator's top-up refills the account (ADR 0011 §4): wait.
      if (spent + assets > balance) continue;
      spent += assets;
      calls.push(multiVaultDepositCall(position, assets));
    } else {
      const shares = await deps.chain.getShares(address, termId, position.curveId);
      // The deposit is not mined yet: wait.
      if (shares === 0n) continue;
      redeemShares.set(row.id, shares);
      calls.push(multiVaultRedeemCall(position, shares));
    }
    rows.push(row);
  }
  return { rows, calls, redeemShares };
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

/**
 * Builds (or reuses) the operation that signs the member's pending rows.
 * Call it before the member clicks "Sign": the click then only asks for the
 * passkey.
 */
export async function prepareMemberOperation(
  deps: MemberSigningDeps,
  userId: string,
): Promise<PrepareMemberOperationResponse> {
  const now = deps.now ?? (() => new Date());
  const { db } = deps;
  const pending = await pendingCount(db, userId);
  const account = await ensureMemberAccount(db, userId);
  const owner = account ? ownerPasskey(await listPasskeysForUser(db, userId), account) : null;
  if (!account || !owner) return { status: "needs_passkey", pending };
  if (pending === 0) return { status: "nothing_to_sign", pending };

  const { rows, calls, redeemShares } = await selectRows(deps, account);
  if (rows.length === 0) return { status: "nothing_to_sign", pending };
  const rowIds = rows.map((row) => row.id);

  const webauthn = {
    rpId: deps.rpId,
    allowCredentials: [
      { id: owner.passkey.credentialId, ...(owner.passkey.transports ? { transports: owner.passkey.transports } : {}) },
    ],
    userVerification: "required" as const,
  };

  const prepared = await db
    .select()
    .from(memberUserOperations)
    .where(and(eq(memberUserOperations.accountId, account.id), eq(memberUserOperations.status, "prepared")));
  const reusable = prepared.find(
    (op) =>
      op.validUntil.getTime() - now().getTime() > REUSE_MARGIN_MS &&
      sameIds(op.attestationIds, rowIds),
  );
  if (reusable) {
    return {
      status: "ready",
      pending,
      operation: {
        id: reusable.id,
        userOpHash: reusable.userOpHash,
        challenge: webAuthnChallenge(reusable.userOpHash as Hex),
        validUntil: reusable.validUntil.toISOString(),
        count: rowIds.length,
      },
      webauthn,
    };
  }
  if (prepared.length > 0) {
    // One nonce, one operation: older drafts can no longer be sent.
    await db
      .update(memberUserOperations)
      .set({ status: "superseded" })
      .where(and(eq(memberUserOperations.accountId, account.id), eq(memberUserOperations.status, "prepared")));
  }

  const sender = getAddress(account.address);
  const [nonce, deployed, fees] = await Promise.all([
    deps.chain.getNonce(sender, ROOT_PASSKEY_NONCE_KEY),
    account.deployedAt ? Promise.resolve(true) : deps.chain.isDeployed(sender),
    deps.bundler.getUserOperationGasPrice(),
  ]);
  const context = {
    account: { id: account.id, address: account.address },
    multiVaultAddress: deps.multiVaultAddress,
    rows,
    redeemShares,
  };
  const nowSeconds = Math.floor(now().getTime() / 1000);
  const draft: Omit<SponsoredUserOperation, "paymaster"> = {
    sender,
    nonce,
    ...(deployed ? {} : memberAccountFactory(owner.key)),
    callData: encodeKernelExecute(calls),
    callGasLimit: 0n,
    verificationGasLimit: 0n,
    preVerificationGas: 0n,
    maxFeePerGas: fees.maxFeePerGas,
    maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
    paymasterVerificationGasLimit: PAYMASTER_VERIFICATION_GAS,
    paymasterPostOpGasLimit: 0n,
  };

  // Estimation carries placeholder signatures; both fail validation without reverting.
  const estimate = await deps.bundler.estimateUserOperationGas({
    ...draft,
    paymaster: deps.paymaster.paymasterAddress,
    paymasterData: await sponsorUserOperation(deps.paymaster, draft, context, { nowSeconds }),
    signature: stubPasskeySignature(deps.rpId),
  });
  const final: Omit<SponsoredUserOperation, "paymaster"> = {
    ...draft,
    // The placeholder passkey signature can skip the P-256 check: add room for it.
    verificationGasLimit: (estimate.verificationGasLimit * 13n) / 10n + 30_000n,
    callGasLimit: (estimate.callGasLimit * 12n) / 10n,
    preVerificationGas: (estimate.preVerificationGas * 11n) / 10n,
  };
  const paymasterData = await sponsorUserOperation(deps.paymaster, final, context, { nowSeconds });
  const userOp: UserOperation<"0.7"> = {
    ...final,
    paymaster: deps.paymaster.paymasterAddress,
    paymasterData,
    signature: "0x",
  };
  const userOpHash = memberUserOperationHash(userOp, deps.chainId);
  const validUntil = new Date((nowSeconds + SPONSORSHIP_TTL_SECONDS) * 1000);

  const [row] = await db
    .insert(memberUserOperations)
    .values({
      userId,
      accountId: account.id,
      userOp: serializeUserOp(userOp),
      userOpHash,
      attestationIds: rowIds,
      validUntil,
    })
    .onConflictDoUpdate({
      // Rebuilt right after a refusal: same nonce, same window, same hash.
      target: memberUserOperations.userOpHash,
      set: { status: "prepared", attestationIds: rowIds, validUntil, error: null },
      setWhere: inArray(memberUserOperations.status, ["failed", "superseded"]),
    })
    .returning({ id: memberUserOperations.id });
  if (!row) throw new Error(`user operation ${userOpHash} is already in flight`);

  return {
    status: "ready",
    pending,
    operation: {
      id: row!.id,
      userOpHash,
      challenge: webAuthnChallenge(userOpHash),
      validUntil: validUntil.toISOString(),
      count: rowIds.length,
    },
    webauthn,
  };
}

function decodeAssertion(assertion: MemberSigningAssertion) {
  const response = assertion.response;
  return {
    authenticatorData: base64UrlToBytes(response.authenticatorData),
    clientDataJSON: new TextDecoder().decode(base64UrlToBytes(response.clientDataJSON)),
    signature: base64UrlToBytes(response.signature),
  };
}

/**
 * Checks the passkey assertion against the prepared operation, encodes it for
 * the validator and sends the operation to the bundler. Rows move to
 * `submitted` before the send, so a withdrawal racing the click queues a
 * redeem instead of cancelling a deposit that is about to land.
 */
export async function submitMemberOperation(
  deps: MemberSigningDeps,
  userId: string,
  operationId: string,
  assertion: MemberSigningAssertion,
): Promise<SubmitMemberOperationResponse> {
  const now = deps.now ?? (() => new Date());
  const { db } = deps;
  const [op] = await db
    .select()
    .from(memberUserOperations)
    .where(and(eq(memberUserOperations.id, operationId), eq(memberUserOperations.userId, userId)))
    .limit(1);
  if (!op) throw new MemberSigningError("operation_not_found", 404);
  if (op.status !== "prepared") throw new MemberSigningError("operation_not_pending", 409);
  if (op.validUntil.getTime() - now().getTime() < SUBMIT_MARGIN_MS) {
    throw new MemberSigningError("operation_expired", 410);
  }

  const [account] = await db
    .select()
    .from(memberAccounts)
    .where(eq(memberAccounts.id, op.accountId))
    .limit(1);
  const owner = account ? ownerPasskey(await listPasskeysForUser(db, userId), account) : null;
  if (!account || !owner) throw new MemberSigningError("operation_stale", 409);
  // Only the passkey that owns the account can sign for it (ADR 0011 §6).
  if (assertion.id !== owner.passkey.credentialId) {
    throw new MemberSigningError("wrong_passkey", 400);
  }

  const userOpHash = op.userOpHash as Hex;
  let decoded: ReturnType<typeof decodeAssertion>;
  let newCounter: number;
  try {
    decoded = decodeAssertion(assertion);
    if (!assertionMatchesUserOp(decoded.clientDataJSON, userOpHash)) throw new Error("challenge");
    const verification = await verifyAuthenticationResponse({
      response: assertion as Parameters<typeof verifyAuthenticationResponse>[0]["response"],
      expectedChallenge: webAuthnChallenge(userOpHash),
      expectedOrigin: deps.origins,
      expectedRPID: deps.rpId,
      requireUserVerification: true,
      credential: {
        id: owner.passkey.credentialId,
        publicKey: owner.passkey.publicKey as Uint8Array<ArrayBuffer>,
        counter: owner.passkey.counter,
        transports: owner.passkey.transports,
      },
    });
    if (!verification.verified) throw new Error("not verified");
    newCounter = verification.authenticationInfo.newCounter;
  } catch {
    throw new MemberSigningError("verification_failed", 400);
  }
  await updatePasskeyCounter(db, owner.passkey.id, newCounter);

  const claimed = await db.transaction(async (tx) => {
    const [claim] = await tx
      .update(memberUserOperations)
      .set({ status: "submitting" })
      .where(and(eq(memberUserOperations.id, op.id), eq(memberUserOperations.status, "prepared")))
      .returning({ id: memberUserOperations.id });
    if (!claim) return "not_pending" as const;
    const rows = await tx
      .select({ id: memberAttestations.id, status: memberAttestations.status })
      .from(memberAttestations)
      .where(inArray(memberAttestations.id, op.attestationIds))
      .for("update");
    if (rows.length !== op.attestationIds.length || rows.some((row) => row.status !== "pending")) {
      // A +1 was withdrawn (or signed elsewhere) since the operation was built.
      await tx
        .update(memberUserOperations)
        .set({ status: "superseded" })
        .where(eq(memberUserOperations.id, op.id));
      return "stale" as const;
    }
    await tx
      .update(memberAttestations)
      .set({ status: "submitted", operationId: op.id, accountId: account.id, updatedAt: now() })
      .where(inArray(memberAttestations.id, op.attestationIds));
    return "claimed" as const;
  });
  if (claimed === "not_pending") throw new MemberSigningError("operation_not_pending", 409);
  if (claimed === "stale") throw new MemberSigningError("operation_stale", 409);

  const signature = encodePasskeySignature(decoded);
  try {
    const sentHash = await deps.bundler.sendUserOperation(
      deserializeUserOp(op.userOp as StoredUserOp, signature),
    );
    if (sentHash.toLowerCase() !== userOpHash.toLowerCase()) {
      throw new Error(`bundler returned another hash: ${sentHash}`);
    }
  } catch (err) {
    const message = (err instanceof Error ? err.message : String(err)).slice(0, 500);
    await db.transaction(async (tx) => {
      await tx
        .update(memberUserOperations)
        .set({ status: "failed", error: message })
        .where(eq(memberUserOperations.id, op.id));
      // Nothing reached the chain: the rows wait for the next prompt.
      await tx
        .update(memberAttestations)
        .set({ status: "pending", operationId: null, updatedAt: now() })
        .where(
          and(eq(memberAttestations.operationId, op.id), eq(memberAttestations.status, "submitted")),
        );
      await tx
        .update(memberAttestations)
        .set({ accountId: null })
        .where(
          and(
            inArray(memberAttestations.id, op.attestationIds),
            eq(memberAttestations.action, "deposit"),
            eq(memberAttestations.status, "pending"),
          ),
        );
    });
    throw new MemberSigningError("bundler_rejected", 502, message);
  }

  await db
    .update(memberUserOperations)
    .set({
      status: "submitted",
      signedAt: now(),
      signerAddress: getAddress(account.address),
      signerCredentialId: owner.passkey.id,
    })
    .where(eq(memberUserOperations.id, op.id));
  deps.monitor?.track(userOpHash);
  return { status: "submitted", userOpHash, count: op.attestationIds.length };
}

export type MemberOperationTrackResult = {
  confirmed: number;
  reverted: number;
  lost: number;
  waiting: number;
  expired: number;
};

/**
 * Outbox poller step: reads receipts of submitted operations and writes
 * `tx_hash` and `published_at` (ADR 0011 §3 step 5). Rows of a lost operation
 * (sponsorship expired, no receipt) go back to "not signed yet".
 */
export async function trackMemberOperations(
  db: AppDatabase,
  bundler: Pick<BundlerClient, "getUserOperationReceipt">,
  options: { now?: () => Date; log?: (message: string, meta?: Record<string, unknown>) => void } = {},
): Promise<MemberOperationTrackResult> {
  const now = options.now ?? (() => new Date());
  const log = options.log ?? (() => {});
  const result: MemberOperationTrackResult = {
    confirmed: 0,
    reverted: 0,
    lost: 0,
    waiting: 0,
    expired: 0,
  };

  const expired = await db
    .update(memberUserOperations)
    .set({ status: "superseded" })
    .where(and(eq(memberUserOperations.status, "prepared"), lt(memberUserOperations.validUntil, now())))
    .returning({ id: memberUserOperations.id });
  result.expired = expired.length;

  const submitted = await db
    .select()
    .from(memberUserOperations)
    .where(eq(memberUserOperations.status, "submitted"))
    .orderBy(asc(memberUserOperations.signedAt))
    .limit(50);

  for (const op of submitted) {
    let receipt;
    try {
      receipt = await bundler.getUserOperationReceipt(op.userOpHash as Hex);
    } catch (err) {
      log("member_operation_receipt_error", {
        operationId: op.id,
        error: (err instanceof Error ? err.message : String(err)).slice(0, 300),
      });
      result.waiting += 1;
      continue;
    }

    if (!receipt) {
      if (now().getTime() - op.validUntil.getTime() < LOST_AFTER_EXPIRY_MS) {
        result.waiting += 1;
        continue;
      }
      // The paymaster signature has expired: the operation can no longer land.
      await db.transaction(async (tx) => {
        await tx
          .update(memberUserOperations)
          .set({ status: "failed", error: "no receipt before the sponsorship expired" })
          .where(eq(memberUserOperations.id, op.id));
        await tx
          .update(memberAttestations)
          .set({ status: "pending", operationId: null, updatedAt: now() })
          .where(eq(memberAttestations.operationId, op.id));
        await tx
          .update(memberAttestations)
          .set({ accountId: null })
          .where(
            and(
              inArray(memberAttestations.id, op.attestationIds),
              eq(memberAttestations.action, "deposit"),
            ),
          );
      });
      result.lost += 1;
      log("member_operation_lost", { operationId: op.id, userOpHash: op.userOpHash });
      continue;
    }

    const at = now();
    await db.transaction(async (tx) => {
      await tx
        .update(memberUserOperations)
        .set({
          status: receipt.success ? "confirmed" : "failed",
          txHash: receipt.transactionHash,
          publishedAt: at,
          error: receipt.success ? null : "reverted on-chain",
        })
        .where(eq(memberUserOperations.id, op.id));
      await tx
        .update(memberAttestations)
        .set({
          status: receipt.success ? "confirmed" : "failed",
          error: receipt.success ? null : "reverted on-chain",
          updatedAt: at,
        })
        .where(eq(memberAttestations.operationId, op.id));
      // Validation ran, so the first operation deployed the account either way.
      await tx
        .update(memberAccounts)
        .set({ deployedAt: at })
        .where(and(eq(memberAccounts.id, op.accountId), isNull(memberAccounts.deployedAt)));
      if (!receipt.success) {
        // A redeem queued behind a deposit that never landed has nothing to redeem.
        const failedDeposits = await tx
          .select({ sourceType: memberAttestations.sourceType, sourceId: memberAttestations.sourceId })
          .from(memberAttestations)
          .where(
            and(eq(memberAttestations.operationId, op.id), eq(memberAttestations.action, "deposit")),
          );
        for (const deposit of failedDeposits) {
          await tx
            .update(memberAttestations)
            .set({ status: "cancelled", updatedAt: at })
            .where(
              and(
                eq(memberAttestations.sourceType, deposit.sourceType),
                eq(memberAttestations.sourceId, deposit.sourceId),
                eq(memberAttestations.action, "redeem"),
                eq(memberAttestations.status, "pending"),
              ),
            );
        }
      }
    });
    if (receipt.success) result.confirmed += 1;
    else result.reverted += 1;
    log(receipt.success ? "member_operation_confirmed" : "member_operation_reverted", {
      operationId: op.id,
      userOpHash: op.userOpHash,
      txHash: receipt.transactionHash,
      rows: op.attestationIds.length,
      gasUsed: receipt.actualGasUsed.toString(),
    });
  }
  return result;
}
