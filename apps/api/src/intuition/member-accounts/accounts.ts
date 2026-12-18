/**
 * Member accounts in Postgres (ADR 0011 §1, §6). The address is
 * counterfactual: computed from the owner passkey, stored here, deployed by
 * the member's first operation. Pure Postgres: no chain, no key.
 */
import {
  MEMBER_ACCOUNT_FACTORY_VERSION,
  memberAccountAddress,
  type PasskeyPublicKey,
} from "@allaboard/blockchain";
import { cose, decodeCredentialPublicKey } from "@simplewebauthn/server/helpers";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { bytesToBigInt } from "viem";
import { listPasskeysForUser, type StoredPasskey } from "../../auth/passkey/credentials.js";
import type { AppDatabase } from "../../db/client.js";
import { memberAccounts, outboxEvents, users } from "../../db/schema.js";

/** Consumed by the publisher: creates `(person) linkedAccount (account)`. */
export const MEMBER_ACCOUNT_CREATED_EVENT = "member_account.created" as const;

export type MemberAccountRow = typeof memberAccounts.$inferSelect;

/**
 * P-256 (ES256) public key of a stored passkey, or null for RS256, EdDSA or
 * an unreadable key. Only P-256 keys can own an account: the validator checks
 * them through the RIP-7212 precompile (ADR 0011 §6).
 */
export function p256PasskeyKey(passkey: Pick<StoredPasskey, "publicKey" | "credentialId">): PasskeyPublicKey | null {
  let key;
  try {
    key = decodeCredentialPublicKey(new Uint8Array(passkey.publicKey));
  } catch {
    return null;
  }
  if (!(key instanceof Map) || !cose.isCOSEPublicKeyEC2(key)) return null;
  const alg = key.get(cose.COSEKEYS.alg);
  const crv = key.get(cose.COSEKEYS.crv);
  const x = key.get(cose.COSEKEYS.x);
  const y = key.get(cose.COSEKEYS.y);
  if (alg !== cose.COSEALG.ES256 || crv !== cose.COSECRV.P256) return null;
  if (!(x instanceof Uint8Array) || !(y instanceof Uint8Array)) return null;
  if (x.length !== 32 || y.length !== 32) return null;
  return { x: bytesToBigInt(x), y: bytesToBigInt(y), credentialId: passkey.credentialId };
}

/** The account in use: the newest one whose owner passkey still exists. */
export async function currentMemberAccount(
  db: Pick<AppDatabase, "select">,
  userId: string,
): Promise<MemberAccountRow | null> {
  const [row] = await db
    .select()
    .from(memberAccounts)
    .where(and(eq(memberAccounts.userId, userId), isNotNull(memberAccounts.ownerCredentialId)))
    .orderBy(desc(memberAccounts.createdAt))
    .limit(1);
  return row ?? null;
}

export async function listMemberAccounts(
  db: AppDatabase,
  userId: string,
): Promise<MemberAccountRow[]> {
  return db
    .select()
    .from(memberAccounts)
    .where(eq(memberAccounts.userId, userId))
    .orderBy(desc(memberAccounts.createdAt));
}

/**
 * Returns the member's current account, creating it from their newest P-256
 * passkey when there is none (first passkey, or every owner passkey deleted).
 * Null when the member has no P-256 passkey yet: they must add one before
 * their first attestation. A new account enqueues its profile link.
 */
export async function ensureMemberAccount(
  db: AppDatabase,
  userId: string,
): Promise<MemberAccountRow | null> {
  const existing = await currentMemberAccount(db, userId);
  if (existing) return existing;

  const passkeys = await listPasskeysForUser(db, userId);
  const owner = passkeys
    .map((passkey) => ({ passkey, key: p256PasskeyKey(passkey) }))
    .filter((entry): entry is { passkey: StoredPasskey; key: PasskeyPublicKey } => entry.key !== null)
    .sort((a, b) => b.passkey.createdAt.getTime() - a.passkey.createdAt.getTime())[0];
  if (!owner) return null;

  const address = memberAccountAddress(owner.key);
  return db.transaction(async (tx) => {
    // Serializes concurrent calls for one member (registration and login race).
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
    const [again] = await tx
      .select()
      .from(memberAccounts)
      .where(and(eq(memberAccounts.userId, userId), isNotNull(memberAccounts.ownerCredentialId)))
      .orderBy(desc(memberAccounts.createdAt))
      .limit(1);
    if (again) return again;

    const [row] = await tx
      .insert(memberAccounts)
      .values({
        userId,
        address,
        ownerCredentialId: owner.passkey.id,
        factoryVersion: MEMBER_ACCOUNT_FACTORY_VERSION,
      })
      .onConflictDoUpdate({
        // Defensive: one passkey always gives the same address.
        target: memberAccounts.address,
        set: { ownerCredentialId: owner.passkey.id },
      })
      .returning();
    await tx
      .insert(outboxEvents)
      .values({
        eventType: MEMBER_ACCOUNT_CREATED_EVENT,
        aggregateId: row!.id,
        payload: { accountId: row!.id, userId, address },
      })
      .onConflictDoNothing();
    return row!;
  });
}
