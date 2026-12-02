/**
 * What a member must sign on-chain (ADR 0011 §2, §3). A product action (a +1,
 * later a vote) counts in Postgres at once; its `member_attestations` row says
 * whether the member's account has signed the matching MultiVault call yet.
 *
 * Attest → one `deposit` row. Withdraw → the pending deposit is cancelled if it
 * was never signed, otherwise one `redeem` row on the account that holds the
 * position. Attesting again while a redeem is still pending cancels the redeem.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { MemberSigningSummary } from "@allaboard/types";
import type { AppDatabase } from "../../db/client.js";
import { memberAttestations } from "../../db/schema.js";
import { loadIntuitionConfig } from "../config.js";
import { loadMemberAccountsConfig } from "./config.js";

export type MemberAttestationRow = typeof memberAttestations.$inferSelect;

/** Product rows a member can sign for. Resource votes join in #216. */
export type MemberAttestationSource = "certification";

/**
 * Member signing is on when the bundler and paymaster are configured and the
 * profile origin (person atoms) is known. Off: product actions stay
 * Postgres-only and the operator publisher works as before (ADR 0009).
 */
export function memberAttestationConfig(
  env: NodeJS.ProcessEnv = process.env,
): { profileOrigin: string; depositWei: bigint } | null {
  const accounts = loadMemberAccountsConfig(env);
  const profileOrigin = loadIntuitionConfig(env).profileOrigin;
  if (!accounts.enabled || !profileOrigin) return null;
  return { profileOrigin, depositWei: accounts.attestationDepositWei };
}

/** Rows that still say something about the position (not cancelled or failed). */
const LIVE_STATUSES = ["pending", "submitted", "confirmed"] as const;

/** Transaction or database: callers enqueue inside their product transaction. */
type Db = Pick<AppDatabase, "select" | "insert" | "update">;

async function latestLiveRow(
  db: Db,
  sourceType: MemberAttestationSource,
  sourceId: string,
): Promise<MemberAttestationRow | null> {
  const [row] = await db
    .select()
    .from(memberAttestations)
    .where(
      and(
        eq(memberAttestations.sourceType, sourceType),
        eq(memberAttestations.sourceId, sourceId),
        inArray(memberAttestations.status, [...LIVE_STATUSES]),
      ),
    )
    .orderBy(desc(memberAttestations.createdAt))
    .limit(1);
  return row ?? null;
}

async function cancel(db: Db, id: string): Promise<void> {
  await db
    .update(memberAttestations)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(and(eq(memberAttestations.id, id), eq(memberAttestations.status, "pending")));
}

/**
 * The member attests: queue a deposit of `assetsWei` on `termId`, unless the
 * position is already held or queued. Idempotent.
 */
export async function enqueueMemberDeposit(
  db: Db,
  input: {
    userId: string;
    sourceType: MemberAttestationSource;
    sourceId: string;
    termId: string;
    assetsWei: bigint;
  },
): Promise<"queued" | "kept" | "redeem_cancelled"> {
  const latest = await latestLiveRow(db, input.sourceType, input.sourceId);
  if (latest?.action === "deposit") return "kept";
  if (latest?.action === "redeem" && latest.status === "pending") {
    // The withdrawal was never signed: the deposit is still on-chain.
    await cancel(db, latest.id);
    return "redeem_cancelled";
  }
  await db.insert(memberAttestations).values({
    userId: input.userId,
    action: "deposit",
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    termId: input.termId,
    assetsWei: input.assetsWei.toString(),
  });
  return "queued";
}

/**
 * The member withdraws: cancel the deposit if it was never signed, otherwise
 * queue a redeem of the whole position on the account that holds it.
 */
export async function enqueueMemberRedeem(
  db: Db,
  input: { userId: string; sourceType: MemberAttestationSource; sourceId: string },
): Promise<"cancelled" | "queued" | "nothing"> {
  const latest = await latestLiveRow(db, input.sourceType, input.sourceId);
  if (!latest || latest.action === "redeem") return "nothing";
  if (latest.status === "pending") {
    await cancel(db, latest.id);
    return "cancelled";
  }
  await db.insert(memberAttestations).values({
    userId: input.userId,
    accountId: latest.accountId,
    action: "redeem",
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    termId: latest.termId,
    curveId: latest.curveId,
  });
  return "queued";
}

/** Counts for the "Sign on Intuition" prompt. */
export async function memberSigningSummary(
  db: AppDatabase,
  userId: string,
): Promise<Omit<MemberSigningSummary, "enabled">> {
  const rows = await db
    .select({ status: memberAttestations.status, value: sql<number>`count(*)::int` })
    .from(memberAttestations)
    .where(eq(memberAttestations.userId, userId))
    .groupBy(memberAttestations.status);
  const count = (status: string) => rows.find((row) => row.status === status)?.value ?? 0;
  return {
    pending: count("pending"),
    submitted: count("submitted"),
    confirmed: count("confirmed"),
    failed: count("failed"),
  };
}
