/**
 * A team member's side of a project +1 on-chain (ADR 0011 §2c, projects.md
 * slice 11). The owner's deposit is a `project_vote` row; each co-contributor
 * the +1 includes has one of their own, in the vault of
 * `(co-contributor) contributedTo (project)`.
 */
import { projectContributorTerms } from "@allaboard/blockchain";
import { and, asc, count, eq, inArray, isNotNull, isNull, type SQL, type SQLWrapper } from "drizzle-orm";
import type { AppDatabase } from "../db/client.js";
import {
  memberAttestations,
  outboxEvents,
  projectContributors,
  projectVoteContributors,
  projectVotes,
} from "../db/schema.js";
import { projectVotesOnChainEnabled } from "./config.js";
import {
  memberAttestationConfig,
  reconcileMemberPosition,
  type MemberAttestationSource,
} from "./member-accounts/attestations.js";

export const PROJECT_CONTRIBUTOR_TERMS_EVENT = "project_contributor.terms_requested" as const;

/**
 * Claims the operator pays for over the life of one project, so that changing
 * the team again and again does not spend without end. Beyond it, a
 * co-contributor shows in the app without a proof.
 */
export const PROJECT_CONTRIBUTOR_CLAIMS_MAX = 10;

export const INCLUSION_SOURCE = "project_vote_contributor" satisfies MemberAttestationSource;

type Tx = Pick<AppDatabase, "select" | "insert" | "update">;
type Contributor = Pick<
  typeof projectContributors.$inferSelect,
  "id" | "userId" | "projectId" | "termsRequestedAt" | "termsPublishedAt"
>;

/**
 * Asks the operator for the co-contributor's claim. False when they will not
 * have one: votes stay off-chain, or the project used its claims. Call it with
 * the project row locked: the cap is counted here.
 */
async function requestContributorTerms(tx: Tx, contributor: Contributor): Promise<boolean> {
  if (!projectVotesOnChainEnabled()) return false;
  if (contributor.termsPublishedAt) return true;
  if (!contributor.termsRequestedAt) {
    const [taken] = await tx
      .select({ value: count() })
      .from(projectContributors)
      .where(
        and(
          eq(projectContributors.projectId, contributor.projectId),
          isNotNull(projectContributors.termsRequestedAt),
        ),
      );
    if ((taken?.value ?? 0) >= PROJECT_CONTRIBUTOR_CLAIMS_MAX) return false;
    await tx
      .update(projectContributors)
      .set({ termsRequestedAt: new Date() })
      .where(eq(projectContributors.id, contributor.id));
  }
  await tx
    .insert(outboxEvents)
    .values({
      eventType: PROJECT_CONTRIBUTOR_TERMS_EVENT,
      aggregateId: contributor.id,
      payload: { id: contributor.id, projectId: contributor.projectId },
    })
    .onConflictDoUpdate({
      target: [outboxEvents.eventType, outboxEvents.aggregateId],
      set: { processedAt: null },
    });
  return true;
}

/** The voter's deposit for one co-contributor, or nothing (`contributorUserId: null`). */
async function syncInclusion(
  tx: Tx,
  input: {
    inclusionId: string;
    voterId: string;
    projectId: string;
    contributorUserId: string | null;
  },
): Promise<void> {
  if (!projectVotesOnChainEnabled()) return;
  const signing = memberAttestationConfig();
  if (!signing) return;
  await reconcileMemberPosition(tx, {
    userId: input.voterId,
    sourceType: INCLUSION_SOURCE,
    sourceId: input.inclusionId,
    termId:
      input.contributorUserId ?
        projectContributorTerms({
          profileOrigin: signing.profileOrigin,
          projectId: input.projectId,
          contributorId: input.contributorUserId,
        }).claim.id
      : null,
    assetsWei: signing.depositWei,
  });
}

/**
 * Queues the deposits of active +1s for the co-contributors they include, and
 * the claims still missing. Idempotent. `where` picks one +1 or one person.
 */
async function openPositions(tx: Tx, where: SQL): Promise<void> {
  const rows = await tx
    .select({
      inclusionId: projectVoteContributors.id,
      voterId: projectVotes.voterId,
      contributor: projectContributors,
    })
    .from(projectVoteContributors)
    .innerJoin(projectVotes, eq(projectVoteContributors.voteId, projectVotes.id))
    .innerJoin(
      projectContributors,
      eq(projectVoteContributors.contributorId, projectContributors.id),
    )
    .where(
      and(
        where,
        isNull(projectVoteContributors.revokedAt),
        isNull(projectVotes.revokedAt),
        eq(projectContributors.status, "accepted"),
      ),
    )
    .orderBy(asc(projectVoteContributors.createdAt), asc(projectVoteContributors.id))
    // A withdrawal at the same moment waits, then sees the deposit it must undo.
    .for("update", { of: projectVoteContributors });
  const claims = new Map<string, boolean>();
  for (const { inclusionId, voterId, contributor } of rows) {
    if (!claims.has(contributor.id)) {
      claims.set(contributor.id, await requestContributorTerms(tx, contributor));
    }
    // No claim, no deposit: it would wait for ever in the member's prompt.
    if (!claims.get(contributor.id)) continue;
    await syncInclusion(tx, {
      inclusionId,
      voterId,
      projectId: contributor.projectId,
      contributorUserId: contributor.userId,
    });
  }
}

/** A +1 was given, or extended to who joined since. */
export function openVotePositions(tx: Tx, voteId: string): Promise<void> {
  return openPositions(tx, eq(projectVoteContributors.voteId, voteId));
}

/** A co-contributor is back, or their claim now exists: the +1s that include them count again. */
export function openContributorPositions(tx: Tx, contributorId: string): Promise<void> {
  return openPositions(tx, eq(projectVoteContributors.contributorId, contributorId));
}

/** The +1 was withdrawn: takes back every deposit, for former co-contributors too. */
export async function closeVotePositions(
  tx: Tx,
  vote: { voterId: string; projectId: string },
  inclusionIds: string[],
): Promise<void> {
  for (const inclusionId of inclusionIds) {
    await syncInclusion(tx, {
      inclusionId,
      voterId: vote.voterId,
      projectId: vote.projectId,
      contributorUserId: null,
    });
  }
}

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
