/**
 * Deposits still to sign, dropped when what they stand for is gone.
 *
 * Keep this file free of `@allaboard/blockchain`: the team code uses it, and the
 * migration script loads that code through the demo data. CI runs migrations
 * before any package is built.
 */
import { and, eq, inArray, type SQLWrapper } from "drizzle-orm";
import type { AppDatabase } from "../db/client.js";
import { memberAttestations, projectVoteContributors } from "../db/schema.js";
import type { MemberAttestationSource } from "./member-accounts/attestations.js";

/** A co-contributor's side of a project +1 (projects.md, slice 11). */
export const INCLUSION_SOURCE = "project_vote_contributor" satisfies MemberAttestationSource;

type Tx = Pick<AppDatabase, "select" | "update">;

/**
 * Drops deposits nobody signed yet. Signed ones stay on-chain as history, and
 * a redeem still to sign stays too: its deposit is on-chain, waiting for it.
 */
export async function cancelUnsignedDeposits(
  tx: Tx,
  sourceType: MemberAttestationSource,
  sourceIds: SQLWrapper,
): Promise<void> {
  await tx
    .update(memberAttestations)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(
      and(
        eq(memberAttestations.sourceType, sourceType),
        inArray(memberAttestations.sourceId, sourceIds),
        eq(memberAttestations.action, "deposit"),
        eq(memberAttestations.status, "pending"),
      ),
    );
}

/** A co-contributor left the team. */
export async function cancelContributorDeposits(tx: Tx, contributorId: string): Promise<void> {
  await cancelUnsignedDeposits(
    tx,
    INCLUSION_SOURCE,
    tx
      .select({ id: projectVoteContributors.id })
      .from(projectVoteContributors)
      .where(eq(projectVoteContributors.contributorId, contributorId)),
  );
}
