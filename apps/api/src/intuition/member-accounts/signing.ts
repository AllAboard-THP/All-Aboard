/**
 * Signing flow of member accounts (ADR 0011 §3, §3a): the API prepares the
 * user operation, the browser signs its hash, the API sends it to the bundler
 * and the outbox poller writes the receipt.
 *
 * Two signers:
 * - the member's **passkey** (one prompt): prepared before the click, so
 *   Safari keeps the WebAuthn call inside the user gesture;
 * - a **device session key** (#214, no prompt): the browser's secp256k1 key
 *   signs the EIP-191 digest of the hash. Its first operation installs it on
 *   the account (Kernel enable mode, carrying the passkey's approval).
 *
 * Pending rows ("not signed yet") are batched into one operation. The web app
 * never sees the operation, only its hash: the paymaster signature stays here.
 */
import {
  assertionMatchesUserOp,
  base64UrlToBytes,
  encodeKernelExecute,
  encodePasskeySignature,
  encodeSessionKeySignature,
  memberAccountFactory,
  memberUserOperationHash,
  multiVaultDepositCall,
  multiVaultRedeemCall,
  ROOT_PASSKEY_NONCE_KEY,
  sessionKeyDigest,
  sessionKeyNonceKey,
  stubPasskeySignature,
  webAuthnChallenge,
  type AccountCall,
  type PasskeyPublicKey,
  type SponsoredUserOperation,
} from "@allaboard/blockchain";
import type {
  MemberSessionKeySignature,
  MemberSigningAssertion,
  MemberSigningWebAuthnOptions,
  PrepareMemberOperationResponse,
  SubmitMemberOperationResponse,
} from "@allaboard/types";
import { verifyAuthenticationResponse } from "@simplewebauthn/server";
import { and, asc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { getAddress, isHex, recoverAddress, size, type Address, type Hex } from "viem";
import type { UserOperation } from "viem/account-abstraction";
import {
  listPasskeysForUser,
  updatePasskeyCounter,
  type StoredPasskey,
} from "../../auth/passkey/credentials.js";
import type { AppDatabase } from "../../db/client.js";
import {
  memberAccounts,
  memberAttestations,
  memberSessionKeys,
  memberUserOperations,
} from "../../db/schema.js";
import { ensureMemberAccount, p256PasskeyKey, type MemberAccountRow } from "./accounts.js";
import {
  isSessionKeyUsable,
  SESSION_KEY_SOURCES,
  sessionKeyPolicyOf,
  type MemberSessionKeyRow,
} from "./session-key-rules.js";
import type { BundlerClient } from "./bundler-client.js";
import type { BundlerMonitor } from "./bundler-monitor.js";
import { SPONSORSHIP_TTL_SECONDS, type PaymasterSigner } from "./paymaster-signer.js";
import {
  sponsorUserOperation,
  type SponsorableRow,
  type SponsorshipContext,
} from "./sponsorship.js";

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
  /** `Kernel.currentNonce()`: 1 for an account not deployed yet. */
  kernelNonce(account: Address): Promise<number>;
  /** Whether this permission is installed on the account (`permissionConfig`). */
  isPermissionInstalled(account: Address, permissionId: Hex): Promise<boolean>;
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
      | "bundler_rejected"
      | "needs_passkey"
      | "session_key_not_found"
      | "session_key_limit",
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

export function ownerPasskey(passkeys: StoredPasskey[], account: MemberAccountRow) {
  const passkey = passkeys.find((row) => row.id === account.ownerCredentialId);
  const key = passkey ? p256PasskeyKey(passkey) : null;
  return passkey && key ? { passkey, key } : null;
}

export type OwnerPasskey = NonNullable<ReturnType<typeof ownerPasskey>>;

/** `navigator.credentials.get` options: the account's owner passkey only. */
export function ownerWebAuthnOptions(deps: Pick<MemberSigningDeps, "rpId">, owner: OwnerPasskey): MemberSigningWebAuthnOptions {
  return {
    rpId: deps.rpId,
    allowCredentials: [
      {
        id: owner.passkey.credentialId,
        ...(owner.passkey.transports ? { transports: owner.passkey.transports } : {}),
      },
    ],
    userVerification: "required",
  };
}

async function pendingCount(db: AppDatabase, userId: string): Promise<number> {
  const [row] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(memberAttestations)
    .where(and(eq(memberAttestations.userId, userId), eq(memberAttestations.status, "pending")));
  return row?.value ?? 0;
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
 * Checks a WebAuthn assertion of the account's owner passkey over `hash` (the
 * challenge), then returns it encoded for the passkey validator. Used for user
 * operations and for session-key approvals.
 */
export async function verifyOwnerAssertion(
  deps: Pick<MemberSigningDeps, "db" | "rpId" | "origins">,
  owner: OwnerPasskey,
  assertion: MemberSigningAssertion,
  hash: Hex,
): Promise<Hex> {
  // Only the passkey that owns the account can sign for it (ADR 0011 §6).
  if (assertion.id !== owner.passkey.credentialId) {
    throw new MemberSigningError("wrong_passkey", 400);
  }
  let decoded: ReturnType<typeof decodeAssertion>;
  let newCounter: number;
  try {
    decoded = decodeAssertion(assertion);
    if (!assertionMatchesUserOp(decoded.clientDataJSON, hash)) throw new Error("challenge");
    const verification = await verifyAuthenticationResponse({
      response: assertion as Parameters<typeof verifyAuthenticationResponse>[0]["response"],
      expectedChallenge: webAuthnChallenge(hash),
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
  await updatePasskeyCounter(deps.db, owner.passkey.id, newCounter);
  return encodePasskeySignature(decoded);
}

/**
 * Pending rows this account can sign now, in creation order: terms created
 * on-chain, deposits the sponsored balance covers, redeems with shares.
 * With a session key, only the rows its policies allow (+1s and votes within
 * the deposit cap; mission validations keep the passkey prompt).
 */
async function selectRows(
  deps: MemberSigningDeps,
  account: MemberAccountRow,
  sessionKey: { sources: ReadonlySet<string>; depositCap: bigint } | null,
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

  // Steps of one product row are signed in order: a vote switch is a redeem
  // then a deposit in the opposite vault, which the MultiVault refuses while
  // the redeem has not landed. A source with a step in flight, or a step
  // skipped here, waits for the next operation.
  const sourceOf = (row: { sourceType: string; sourceId: string }) => `${row.sourceType}:${row.sourceId}`;
  const waiting = new Set<string>();
  if (candidates.length > 0) {
    const inFlight = await deps.db
      .select({ sourceType: memberAttestations.sourceType, sourceId: memberAttestations.sourceId })
      .from(memberAttestations)
      .where(
        and(
          eq(memberAttestations.userId, account.userId),
          eq(memberAttestations.status, "submitted"),
          inArray(
            memberAttestations.sourceId,
            [...new Set(candidates.map((row) => row.sourceId))],
          ),
        ),
      );
    for (const row of inFlight) waiting.add(sourceOf(row));
  }

  const stale: string[] = [];
  for (const row of candidates) {
    if (rows.length >= MAX_ROWS_PER_OPERATION) break;
    const source = sourceOf(row);
    if (waiting.has(source)) continue;
    const skip = () => void waiting.add(source);
    // Held by a previous account, whose owner passkey is gone: nobody can sign it.
    if (row.accountId && row.accountId !== account.id) {
      stale.push(row.id);
      continue;
    }
    // A session key signs +1s and votes within its cap; the rest waits for the passkey.
    if (sessionKey && !sessionKey.sources.has(row.sourceType)) {
      skip();
      continue;
    }
    if (sessionKey && row.action === "deposit" && BigInt(row.assetsWei ?? "0") > sessionKey.depositCap) {
      skip();
      continue;
    }
    const termId = row.termId as Hex;
    if (!created.has(termId)) created.set(termId, await deps.chain.isTermCreated(termId));
    // The operator has not created the term yet (ADR 0011 §2): wait.
    if (!created.get(termId)) {
      skip();
      continue;
    }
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
      if (spent + assets > balance) {
        skip();
        continue;
      }
      spent += assets;
      calls.push(multiVaultDepositCall(position, assets));
    } else {
      const shares = await deps.chain.getShares(address, termId, position.curveId);
      // The deposit is not mined yet: wait.
      if (shares === 0n) {
        skip();
        continue;
      }
      redeemShares.set(row.id, shares);
      calls.push(multiVaultRedeemCall(position, shares));
    }
    rows.push(row);
  }
  if (stale.length > 0) {
    await deps.db
      .update(memberAttestations)
      .set({ status: "cancelled", error: "previous account", updatedAt: new Date() })
      .where(and(inArray(memberAttestations.id, stale), eq(memberAttestations.status, "pending")));
  }
  return { rows, calls, redeemShares };
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

/**
 * Builds and sponsors one operation: nonce, factory call if the account is not
 * deployed, fees and gas limits from Alto (estimated with `stubSignature`),
 * then the paymaster signature after the policy check.
 */
export async function buildSponsoredOperation(
  deps: MemberSigningDeps,
  input: {
    account: MemberAccountRow;
    ownerKey: PasskeyPublicKey;
    calls: AccountCall[];
    context: SponsorshipContext;
    nonceKey: bigint;
    stubSignature: Hex;
  },
): Promise<{ userOp: UserOperation<"0.7">; userOpHash: Hex; validUntil: Date }> {
  const now = deps.now ?? (() => new Date());
  const sender = getAddress(input.account.address);
  const [nonce, deployed, fees] = await Promise.all([
    deps.chain.getNonce(sender, input.nonceKey),
    input.account.deployedAt ? Promise.resolve(true) : deps.chain.isDeployed(sender),
    deps.bundler.getUserOperationGasPrice(),
  ]);
  const nowSeconds = Math.floor(now().getTime() / 1000);
  const draft: Omit<SponsoredUserOperation, "paymaster"> = {
    sender,
    nonce,
    ...(deployed ? {} : memberAccountFactory(input.ownerKey)),
    callData: encodeKernelExecute(input.calls),
    callGasLimit: 0n,
    verificationGasLimit: 0n,
    preVerificationGas: 0n,
    maxFeePerGas: fees.maxFeePerGas,
    maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
    paymasterVerificationGasLimit: PAYMASTER_VERIFICATION_GAS,
    paymasterPostOpGasLimit: 0n,
  };

  // Estimation carries placeholder signatures that fail validation without reverting.
  const estimate = await deps.bundler.estimateUserOperationGas({
    ...draft,
    paymaster: deps.paymaster.paymasterAddress,
    paymasterData: await sponsorUserOperation(deps.paymaster, draft, input.context, { nowSeconds }),
    signature: input.stubSignature,
  });
  const final: Omit<SponsoredUserOperation, "paymaster"> = {
    ...draft,
    // A placeholder signature can skip the signature check: add room for it.
    verificationGasLimit: (estimate.verificationGasLimit * 13n) / 10n + 30_000n,
    callGasLimit: (estimate.callGasLimit * 12n) / 10n,
    preVerificationGas: (estimate.preVerificationGas * 11n) / 10n,
  };
  const paymasterData = await sponsorUserOperation(deps.paymaster, final, input.context, {
    nowSeconds,
  });
  const userOp: UserOperation<"0.7"> = {
    ...final,
    paymaster: deps.paymaster.paymasterAddress,
    paymasterData,
    signature: "0x",
  };
  return {
    userOp,
    userOpHash: memberUserOperationHash(userOp, deps.chainId),
    validUntil: new Date((nowSeconds + SPONSORSHIP_TTL_SECONDS) * 1000),
  };
}

/** Stores a prepared operation (or revives a refused one with the same hash). */
export async function storePreparedOperation(
  db: AppDatabase,
  input: {
    userId: string;
    accountId: string;
    userOp: UserOperation<"0.7">;
    userOpHash: Hex;
    attestationIds: string[];
    validUntil: Date;
    purpose?: "attest" | "revoke_session_key";
    sessionKeyId?: string | null;
    enablesSessionKey?: boolean;
  },
): Promise<string> {
  const fields = {
    attestationIds: input.attestationIds,
    validUntil: input.validUntil,
    purpose: input.purpose ?? "attest",
    sessionKeyId: input.sessionKeyId ?? null,
    enablesSessionKey: input.enablesSessionKey ?? false,
  };
  const [row] = await db
    .insert(memberUserOperations)
    .values({
      userId: input.userId,
      accountId: input.accountId,
      userOp: serializeUserOp(input.userOp),
      userOpHash: input.userOpHash,
      ...fields,
    })
    .onConflictDoUpdate({
      // Rebuilt right after a refusal: same nonce, same window, same hash.
      target: memberUserOperations.userOpHash,
      set: { status: "prepared", error: null, ...fields },
      setWhere: inArray(memberUserOperations.status, ["failed", "superseded"]),
    })
    .returning({ id: memberUserOperations.id });
  if (!row) throw new Error(`user operation ${input.userOpHash} is already in flight`);
  return row.id;
}

/** One nonce, one operation: older drafts of this account can no longer be sent. */
export async function supersedePrepared(db: AppDatabase, accountId: string): Promise<void> {
  await db
    .update(memberUserOperations)
    .set({ status: "superseded" })
    .where(and(eq(memberUserOperations.accountId, accountId), eq(memberUserOperations.status, "prepared")));
}

type PreparedRow = typeof memberUserOperations.$inferSelect;

function readyResponse(
  deps: MemberSigningDeps,
  op: Pick<PreparedRow, "id" | "userOpHash" | "validUntil">,
  count: number,
  pending: number,
  signer: { owner: OwnerPasskey } | { sessionKeyId: string },
): PrepareMemberOperationResponse {
  const base = {
    id: op.id,
    userOpHash: op.userOpHash,
    validUntil: op.validUntil.toISOString(),
    count,
  };
  if ("sessionKeyId" in signer) {
    return {
      status: "ready",
      signer: "session_key",
      pending,
      sessionKeyId: signer.sessionKeyId,
      operation: { ...base, digest: sessionKeyDigest(op.userOpHash as Hex) },
    };
  }
  return {
    status: "ready",
    signer: "passkey",
    pending,
    operation: { ...base, challenge: webAuthnChallenge(op.userOpHash as Hex) },
    webauthn: ownerWebAuthnOptions(deps, signer.owner),
  };
}

/**
 * Builds (or reuses) the operation that signs the member's pending rows.
 *
 * Without `sessionKeyId`: signed by the passkey. Call it before the member
 * clicks "Sign": the click then only asks for the passkey.
 *
 * With `sessionKeyId`: signed by that device key, no prompt. Its first
 * operation installs it (enable mode). If the key cannot sign any more
 * (expired, used up, revoked, approval stale), `session_key_unusable`.
 */
export async function prepareMemberOperation(
  deps: MemberSigningDeps,
  userId: string,
  options: { sessionKeyId?: string } = {},
): Promise<PrepareMemberOperationResponse> {
  const now = deps.now ?? (() => new Date());
  const { db } = deps;
  const pending = await pendingCount(db, userId);
  const account = await ensureMemberAccount(db, userId);
  const owner = account ? ownerPasskey(await listPasskeysForUser(db, userId), account) : null;
  if (!account || !owner) return { status: "needs_passkey", pending };

  let key: MemberSessionKeyRow | null = null;
  if (options.sessionKeyId) {
    [key = null] = await db
      .select()
      .from(memberSessionKeys)
      .where(
        and(
          eq(memberSessionKeys.id, options.sessionKeyId),
          eq(memberSessionKeys.userId, userId),
          eq(memberSessionKeys.accountId, account.id),
        ),
      )
      .limit(1);
    if (!key || !isSessionKeyUsable(key, now())) return { status: "session_key_unusable", pending };
  }
  if (pending === 0) return { status: "nothing_to_sign", pending };

  const { rows, calls, redeemShares } = await selectRows(
    deps,
    account,
    key ? { sources: SESSION_KEY_SOURCES, depositCap: BigInt(key.depositCapWei) } : null,
  );
  if (rows.length === 0) return { status: "nothing_to_sign", pending };
  const rowIds = rows.map((row) => row.id);
  const sender = getAddress(account.address);

  let enable = false;
  if (key) {
    const installed =
      key.status === "active" ||
      (await deps.chain.isPermissionInstalled(sender, key.permissionId as Hex));
    if (installed && key.status === "approved") {
      // Installed by an operation whose receipt we have not read yet.
      await db
        .update(memberSessionKeys)
        .set({ status: "active", installedAt: now() })
        .where(and(eq(memberSessionKeys.id, key.id), eq(memberSessionKeys.status, "approved")));
    }
    if (!installed) {
      // The approval is bound to the Kernel nonce: another install since makes it stale.
      if ((await deps.chain.kernelNonce(sender)) !== key.kernelNonce) {
        await db
          .update(memberSessionKeys)
          .set({ status: "revoked", revokedAt: now(), enableSignature: null })
          .where(eq(memberSessionKeys.id, key.id));
        return { status: "session_key_unusable", pending };
      }
      enable = true;
    }
  }
  const signer = key ? { sessionKeyId: key.id } : { owner };

  const prepared = await db
    .select()
    .from(memberUserOperations)
    .where(and(eq(memberUserOperations.accountId, account.id), eq(memberUserOperations.status, "prepared")));
  const reusable = prepared.find(
    (op) =>
      op.purpose === "attest" &&
      op.sessionKeyId === (key?.id ?? null) &&
      op.enablesSessionKey === enable &&
      op.validUntil.getTime() - now().getTime() > REUSE_MARGIN_MS &&
      sameIds(op.attestationIds, rowIds),
  );
  if (reusable) return readyResponse(deps, reusable, rowIds.length, pending, signer);
  if (prepared.length > 0) await supersedePrepared(db, account.id);

  const policy = key ? sessionKeyPolicyOf(key, account, deps.multiVaultAddress) : null;
  const built = await buildSponsoredOperation(deps, {
    account,
    ownerKey: owner.key,
    calls,
    context: {
      account: { id: account.id, address: account.address },
      multiVaultAddress: deps.multiVaultAddress,
      rows,
      redeemShares,
    },
    nonceKey:
      key ? sessionKeyNonceKey(key.permissionId as Hex, enable) : ROOT_PASSKEY_NONCE_KEY,
    stubSignature:
      key && policy ?
        encodeSessionKeySignature(
          enable ? { enable: { policy, passkeySignature: key.enableSignature as Hex } } : {},
        )
      : stubPasskeySignature(deps.rpId),
  });
  const id = await storePreparedOperation(db, {
    userId,
    accountId: account.id,
    userOp: built.userOp,
    userOpHash: built.userOpHash,
    attestationIds: rowIds,
    validUntil: built.validUntil,
    sessionKeyId: key?.id ?? null,
    enablesSessionKey: enable,
  });
  return readyResponse(
    deps,
    { id, userOpHash: built.userOpHash, validUntil: built.validUntil },
    rowIds.length,
    pending,
    signer,
  );
}

export type SubmitBody = MemberSigningAssertion | MemberSessionKeySignature;

async function sessionKeySignature(
  key: MemberSessionKeyRow,
  account: MemberAccountRow,
  multiVault: Address,
  op: PreparedRow,
  body: SubmitBody,
): Promise<Hex> {
  if (!("signature" in body) || !isHex(body.signature) || size(body.signature) !== 65) {
    throw new MemberSigningError("verification_failed", 400);
  }
  let signer: Address;
  try {
    signer = await recoverAddress({
      hash: sessionKeyDigest(op.userOpHash as Hex),
      signature: body.signature,
    });
  } catch {
    throw new MemberSigningError("verification_failed", 400);
  }
  if (signer.toLowerCase() !== key.signerAddress.toLowerCase()) {
    throw new MemberSigningError("verification_failed", 400);
  }
  return encodeSessionKeySignature({
    ecdsaSignature: body.signature,
    ...(op.enablesSessionKey ?
      {
        enable: {
          policy: sessionKeyPolicyOf(key, account, multiVault),
          passkeySignature: key.enableSignature as Hex,
        },
      }
    : {}),
  });
}

/**
 * Checks the signature against the prepared operation, encodes it for the
 * account and sends the operation to the bundler: a passkey assertion, or the
 * session key's signature of the digest. Rows move to `submitted` before the
 * send, so a withdrawal racing the click queues a redeem instead of cancelling
 * a deposit that is about to land.
 */
export async function submitMemberOperation(
  deps: MemberSigningDeps,
  userId: string,
  operationId: string,
  body: SubmitBody,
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

  const revokes = op.purpose === "revoke_session_key";
  let signature: Hex;
  let key: MemberSessionKeyRow | null = null;
  // A removal names the device it removes, but the passkey signs it.
  if (op.sessionKeyId && !revokes) {
    [key = null] = await db
      .select()
      .from(memberSessionKeys)
      .where(eq(memberSessionKeys.id, op.sessionKeyId))
      .limit(1);
    if (!key || (key.status !== "approved" && key.status !== "active")) {
      throw new MemberSigningError("operation_stale", 409);
    }
    signature = await sessionKeySignature(key, account, deps.multiVaultAddress, op, body);
  } else {
    if (!("response" in body)) throw new MemberSigningError("verification_failed", 400);
    signature = await verifyOwnerAssertion(deps, owner, body, op.userOpHash as Hex);
  }

  const claimed = await db.transaction(async (tx) => {
    const [claim] = await tx
      .update(memberUserOperations)
      .set({ status: "submitting" })
      .where(and(eq(memberUserOperations.id, op.id), eq(memberUserOperations.status, "prepared")))
      .returning({ id: memberUserOperations.id });
    if (!claim) return "not_pending" as const;
    if (revokes) {
      if (op.sessionKeyId) {
        await tx
          .update(memberSessionKeys)
          .set({ status: "revoking" })
          .where(eq(memberSessionKeys.id, op.sessionKeyId));
      }
      return "claimed" as const;
    }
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

  try {
    const sentHash = await deps.bundler.sendUserOperation(
      deserializeUserOp(op.userOp as StoredUserOp, signature),
    );
    if (sentHash.toLowerCase() !== op.userOpHash.toLowerCase()) {
      throw new Error(`bundler returned another hash: ${sentHash}`);
    }
  } catch (err) {
    const message = (err instanceof Error ? err.message : String(err)).slice(0, 500);
    await db.transaction(async (tx) => {
      await tx
        .update(memberUserOperations)
        .set({ status: "failed", error: message })
        .where(eq(memberUserOperations.id, op.id));
      await releaseOperation(tx, op, now());
    });
    throw new MemberSigningError("bundler_rejected", 502, message);
  }

  await db
    .update(memberUserOperations)
    .set({
      status: "submitted",
      signedAt: now(),
      signerAddress: getAddress(account.address),
      signerCredentialId: key ? null : owner.passkey.id,
    })
    .where(eq(memberUserOperations.id, op.id));
  if (key && !revokes) {
    await db
      .update(memberSessionKeys)
      .set({ used: sql`${memberSessionKeys.used} + 1`, lastUsedAt: now() })
      .where(eq(memberSessionKeys.id, key.id));
  }
  deps.monitor?.track(op.userOpHash as Hex);
  return { status: "submitted", userOpHash: op.userOpHash, count: op.attestationIds.length };
}

type Tx = Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];

/**
 * Nothing of this operation reached the chain: its rows wait for the next
 * signature, and a device being removed is still installed.
 */
async function releaseOperation(tx: Tx, op: PreparedRow, at: Date): Promise<void> {
  if (op.purpose === "revoke_session_key") {
    if (op.sessionKeyId) {
      await tx
        .update(memberSessionKeys)
        .set({ status: "active" })
        .where(and(eq(memberSessionKeys.id, op.sessionKeyId), eq(memberSessionKeys.status, "revoking")));
    }
    return;
  }
  await tx
    .update(memberAttestations)
    .set({ status: "pending", operationId: null, updatedAt: at })
    .where(and(eq(memberAttestations.operationId, op.id), eq(memberAttestations.status, "submitted")));
  if (op.attestationIds.length > 0) {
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
  }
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
 *
 * `userId` limits the step to one member's operations. The poller leaves it
 * unset; tests set it, since test files share one database and a step with a
 * shifted clock would otherwise expire other files' operations.
 */
export async function trackMemberOperations(
  db: AppDatabase,
  bundler: Pick<BundlerClient, "getUserOperationReceipt">,
  options: {
    now?: () => Date;
    log?: (message: string, meta?: Record<string, unknown>) => void;
    userId?: string;
  } = {},
): Promise<MemberOperationTrackResult> {
  const now = options.now ?? (() => new Date());
  const log = options.log ?? (() => {});
  const ofUser = options.userId ? eq(memberUserOperations.userId, options.userId) : undefined;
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
    .where(
      and(eq(memberUserOperations.status, "prepared"), lt(memberUserOperations.validUntil, now()), ofUser),
    )
    .returning({ id: memberUserOperations.id });
  result.expired = expired.length;

  const submitted = await db
    .select()
    .from(memberUserOperations)
    .where(and(eq(memberUserOperations.status, "submitted"), ofUser))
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
        await releaseOperation(tx, op, now());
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
      if (op.enablesSessionKey && op.sessionKeyId) {
        // Enable mode installs the permission during validation, even if a call reverts.
        await tx
          .update(memberSessionKeys)
          .set({ status: "active", installedAt: at })
          .where(and(eq(memberSessionKeys.id, op.sessionKeyId), eq(memberSessionKeys.status, "approved")));
      }
      if (op.purpose === "revoke_session_key" && op.sessionKeyId) {
        await tx
          .update(memberSessionKeys)
          .set(
            receipt.success ?
              { status: "revoked", revokedAt: at, enableSignature: null }
            : { status: "active" },
          )
          .where(and(eq(memberSessionKeys.id, op.sessionKeyId), eq(memberSessionKeys.status, "revoking")));
      }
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
