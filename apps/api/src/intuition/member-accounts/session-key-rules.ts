/**
 * Pure rules of device session keys (ADR 0011 §3a, #214): the on-chain policy
 * of a stored key, whether it can sign now, and which rows it may sign.
 */
import type { SessionKeyPolicy } from "@allaboard/blockchain";
import type { MemberSessionKeySummary } from "@allaboard/types";
import { getAddress, type Address } from "viem";
import type { memberSessionKeys } from "../../db/schema.js";

export type MemberSessionKeyRow = typeof memberSessionKeys.$inferSelect;

/**
 * Rows a session key may sign without a prompt: skill +1s, resource votes
 * (#216) and project +1s (§2c), one row per team member. Mission validations keep the passkey prompt
 * (ADR 0011 §3a).
 */
export const SESSION_KEY_SOURCES: ReadonlySet<string> = new Set([
  "certification",
  "resource_vote",
  "project_vote",
  "project_vote_contributor",
]);

/** Stop using a key this long before it expires: its operation might land late. */
export const SESSION_KEY_MIN_REMAINING_MS = 60 * 60 * 1000;

/** The policy the key was approved with; any change gives another permission id. */
export function sessionKeyPolicyOf(
  key: Pick<MemberSessionKeyRow, "signerAddress" | "depositCapWei" | "validUntil" | "quota">,
  account: { address: string },
  multiVault: Address,
): SessionKeyPolicy {
  return {
    account: getAddress(account.address),
    multiVault,
    sessionKey: getAddress(key.signerAddress),
    depositCap: BigInt(key.depositCapWei),
    validUntil: Math.floor(key.validUntil.getTime() / 1000),
    quota: key.quota,
  };
}

/** Approved or installed, not about to expire, quota left. */
export function isSessionKeyUsable(key: MemberSessionKeyRow, now: Date): boolean {
  if (key.status === "approved" && !key.enableSignature) return false;
  return (
    (key.status === "approved" || key.status === "active") &&
    key.validUntil.getTime() - now.getTime() > SESSION_KEY_MIN_REMAINING_MS &&
    key.used < key.quota
  );
}

export function sessionKeySummary(key: MemberSessionKeyRow, now: Date): MemberSessionKeySummary {
  return {
    id: key.id,
    address: key.signerAddress,
    ...(key.label ? { label: key.label } : {}),
    status: key.status as MemberSessionKeySummary["status"],
    validUntil: key.validUntil.toISOString(),
    quota: key.quota,
    used: key.used,
    usable: isSessionKeyUsable(key, now),
    createdAt: key.createdAt.toISOString(),
    ...(key.lastUsedAt ? { lastUsedAt: key.lastUsedAt.toISOString() } : {}),
  };
}
