/**
 * What a member must sign on-chain (ADR 0011 §2, §3). A product action (a +1,
 * later a vote) counts in Postgres at once; its `member_attestations` row says
 * whether the member's account has signed the matching MultiVault call yet.
 *
 * Attest → one `deposit` row. Withdraw → the pending deposit is cancelled if it
 * was never signed, otherwise one `redeem` row on the account that holds the
 * position. Attesting again while a redeem is still pending cancels the redeem.
 *
 * A resource vote can also switch sides: {@link reconcileMemberPosition} moves
 * the position from one vault to the other (ADR 0011 §2b).
 */
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { MemberSigningSummary } from "@allaboard/types";
import type { AppDatabase } from "../../db/client.js";
import { memberAttestations } from "../../db/schema.js";
import { loadIntuitionConfig } from "../config.js";
import { currentMemberAccount } from "./accounts.js";
import { loadMemberAccountsConfig } from "./config.js";

export type MemberAttestationRow = typeof memberAttestations.$inferSelect;

/**
 * Product rows a member can sign for: skill +1s, resource votes (#216), project
 * +1s, and the co-contributors a project +1 includes (one row per person).
 */
export type MemberAttestationSource =
  | "certification"
  | "resource_vote"
  | "project_vote"
  | "project_vote_contributor";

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

type Position = { termId: string; curveId: number; accountId: string | null } | null;

/** Where the position ends after these rows, in order (null: nothing held). */
function positionAfter(rows: MemberAttestationRow[]): Position {
  let held: Position = null;
  for (const row of rows) {
    held =
      row.action === "deposit" ?
        { termId: row.termId, curveId: row.curveId, accountId: row.accountId }
      : null;
  }
  return held;
}

/**
 * Makes the member's position on one product row match `termId`: a deposit
 * there, or nothing (`null`). For a resource vote, `termId` is the claim's
 * vault (+1) or its counter vault (-1). Idempotent.
 *
 * Rows already queued that lead to the same place are kept. Otherwise they
 * are cancelled and the difference with what is signed (submitted or
 * confirmed) is queued: a redeem of the held position, then a deposit. The
 * redeem must come first: the MultiVault refuses a deposit in a counter vault
 * while the account holds shares in the claim (`MultiVault_HasCounterStake`).
 *
 * A position held by a previous account (its owner passkey was deleted) can
 * no longer be redeemed: it stays on-chain, and the new account deposits.
 */
export async function reconcileMemberPosition(
  db: Db,
  input: {
    userId: string;
    sourceType: MemberAttestationSource;
    sourceId: string;
    termId: string | null;
    assetsWei: bigint;
    now?: Date;
  },
): Promise<"kept" | "queued"> {
  const rows = await db
    .select()
    .from(memberAttestations)
    .where(
      and(
        eq(memberAttestations.sourceType, input.sourceType),
        eq(memberAttestations.sourceId, input.sourceId),
        inArray(memberAttestations.status, [...LIVE_STATUSES]),
      ),
    )
    .orderBy(asc(memberAttestations.createdAt));
  const target = input.termId?.toLowerCase() ?? null;
  const same = (position: Position) => (position?.termId.toLowerCase() ?? null) === target;
  if (same(positionAfter(rows))) return "kept";

  for (const row of rows) {
    if (row.status === "pending") await cancel(db, row.id);
  }
  const held = positionAfter(rows.filter((row) => row.status !== "pending"));
  const now = input.now ?? new Date();
  // Distinct timestamps keep the redeem before the deposit (rows are signed in that order).
  let step = 0;
  const at = () => new Date(now.getTime() + step++);

  if (held && !same(held)) {
    const current = await currentMemberAccount(db, input.userId);
    if (!held.accountId || held.accountId === current?.id) {
      await db.insert(memberAttestations).values({
        userId: input.userId,
        accountId: held.accountId,
        action: "redeem",
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        termId: held.termId,
        curveId: held.curveId,
        createdAt: at(),
        updatedAt: now,
      });
    }
  }
  if (input.termId && !same(held)) {
    await db.insert(memberAttestations).values({
      userId: input.userId,
      action: "deposit",
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      termId: input.termId,
      assetsWei: input.assetsWei.toString(),
      createdAt: at(),
      updatedAt: now,
    });
  }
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
