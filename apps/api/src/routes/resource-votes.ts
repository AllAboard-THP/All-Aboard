import type { FastifyInstance, FastifyRequest } from "fastify";
import { and, count, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { counterTripleId, type Hex } from "@allaboard/blockchain";
import type {
  ResourceVoteBlocker,
  ResourceVoteReason,
  ResourceViewerVote,
  ResourceVotesResponse,
  UserResourceScoreResponse,
} from "@allaboard/types";
import type { EvaluateModerationFn } from "../agent/moderation.js";
import { isUuid } from "../auth/passkey/config.js";
import { verifySession } from "../auth/session.js";
import type { AppDatabase } from "../db/client.js";
import {
  helpRequests,
  memberAccounts,
  memberAttestations,
  memberUserOperations,
  outboxEvents,
  resources,
  resourceVotes,
  responses,
} from "../db/schema.js";
import {
  authorIdKeysFromRow,
  getJwtUser,
  resolveAuthenticatedUser,
  type AuthenticatedUser,
} from "../lib/auth-helpers.js";
import { enqueueResourceTerms } from "../intuition/resource-publisher.js";
import { syncVotePosition } from "../intuition/resource-vote-positions.js";
import { castResourceVoteBodySchema } from "../lib/schemas.js";
import {
  contentShouldBeFlagged,
  moderationContentFromFields,
} from "../services/profanity.js";

/**
 * One event per vote row, overwritten on every change: the payload is the
 * current state (`value: null` once withdrawn). The on-chain slice reconciles
 * the member's position with it (resource-votes.md, slice 3).
 */
export const RESOURCE_VOTE_CHANGED = "resource_vote.changed";

/** Max vote actions per member in a rolling 24 hours, as for skill +1s. */
export const RESOURCE_VOTES_PER_DAY = 20;

type ResourceRow = typeof resources.$inferSelect;

/** A term id, as the publisher stores it. */
const BYTES32 = /^0x[0-9a-f]{64}$/i;
type VoteRow = typeof resourceVotes.$inferSelect;

const EMPTY_REASONS = (): Record<ResourceVoteReason, number> => ({
  outdated: 0,
  incorrect: 0,
  off_topic: 0,
  low_quality: 0,
});

async function loadPublishedResource(
  db: AppDatabase,
  id: string,
): Promise<ResourceRow | null> {
  if (!isUuid(id)) return null;
  const rows = await db
    .select()
    .from(resources)
    .where(and(eq(resources.id, id), eq(resources.status, "published")))
    .limit(1);
  return rows[0] ?? null;
}

async function resolveViewer(
  db: AppDatabase,
  request: FastifyRequest,
): Promise<AuthenticatedUser | null> {
  const jwtUser = getJwtUser(request);
  return resolveAuthenticatedUser(db, jwtUser.sub, jwtUser.role);
}

/** Viewer for public routes: null when there is no valid token. */
async function optionalViewer(
  db: AppDatabase,
  request: FastifyRequest,
): Promise<AuthenticatedUser | null> {
  if (!(await verifySession(request, db))) return null;
  return resolveViewer(db, request);
}

/**
 * Eligible = the member wrote a help request, or answered one, on the
 * resource's subject (decision 1). A resource without a subject has no
 * eligible voters (open question 4, settled for slice 1).
 */
export async function isEligibleVoter(
  db: AppDatabase,
  voter: { id: string; email: string },
  subjectId: string | null,
): Promise<boolean> {
  if (!subjectId) return false;
  const keys = authorIdKeysFromRow(voter);
  const asked = await db
    .select({ id: helpRequests.id })
    .from(helpRequests)
    .where(
      and(
        eq(helpRequests.subjectId, subjectId),
        inArray(helpRequests.authorId, keys),
        isNull(helpRequests.deletedAt),
        eq(helpRequests.flaggedForModeration, false),
      ),
    )
    .limit(1);
  if (asked.length > 0) return true;
  const answered = await db
    .select({ id: responses.id })
    .from(responses)
    .innerJoin(helpRequests, eq(responses.helpRequestId, helpRequests.id))
    .where(
      and(
        eq(helpRequests.subjectId, subjectId),
        inArray(responses.authorId, keys),
        isNull(helpRequests.deletedAt),
        eq(responses.flaggedForModeration, false),
      ),
    )
    .limit(1);
  return answered.length > 0;
}

async function blockerFor(
  db: AppDatabase,
  viewer: AuthenticatedUser | null,
  resource: ResourceRow,
): Promise<ResourceVoteBlocker | undefined> {
  if (!viewer) return "anonymous";
  if (viewer.id === resource.userId) return "self_vote";
  if (!(await isEligibleVoter(db, viewer, resource.subjectId))) {
    return "not_eligible";
  }
  return undefined;
}

async function loadActiveVote(
  db: AppDatabase,
  resourceId: string,
  voterId: string,
): Promise<VoteRow | null> {
  const rows = await db
    .select()
    .from(resourceVotes)
    .where(
      and(
        eq(resourceVotes.resourceId, resourceId),
        eq(resourceVotes.voterId, voterId),
        isNull(resourceVotes.revokedAt),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

/**
 * The voter's deposit for their current vote (ADR 0011 §2b): the latest live
 * deposit row of this vote, with its account and transaction once signed.
 */
async function voteSignature(
  db: AppDatabase,
  voteId: string,
): Promise<NonNullable<ResourceViewerVote["signature"]> | null> {
  const [row] = await db
    .select({
      action: memberAttestations.action,
      status: memberAttestations.status,
      account: memberAccounts.address,
      txHash: memberUserOperations.txHash,
    })
    .from(memberAttestations)
    .leftJoin(memberAccounts, eq(memberAttestations.accountId, memberAccounts.id))
    .leftJoin(memberUserOperations, eq(memberAttestations.operationId, memberUserOperations.id))
    .where(
      and(
        eq(memberAttestations.sourceType, "resource_vote"),
        eq(memberAttestations.sourceId, voteId),
        inArray(memberAttestations.status, ["pending", "submitted", "confirmed"]),
      ),
    )
    .orderBy(desc(memberAttestations.createdAt))
    .limit(1);
  if (!row || row.action !== "deposit") return null;
  return {
    status: row.status as "pending" | "submitted" | "confirmed",
    ...(row.account ? { account: row.account } : {}),
    ...(row.status === "confirmed" && row.txHash ? { txHash: row.txHash } : {}),
  };
}

async function buildVotesResponse(
  db: AppDatabase,
  resource: ResourceRow,
  viewer: AuthenticatedUser | null,
): Promise<ResourceVotesResponse> {
  const rows = await db
    .select({
      value: resourceVotes.value,
      reason: resourceVotes.reason,
      total: count(),
    })
    .from(resourceVotes)
    .where(
      and(
        eq(resourceVotes.resourceId, resource.id),
        isNull(resourceVotes.revokedAt),
      ),
    )
    .groupBy(resourceVotes.value, resourceVotes.reason);

  let up = 0;
  let down = 0;
  const downReasons = EMPTY_REASONS();
  for (const row of rows) {
    if (row.value === 1) {
      up += row.total;
    } else {
      down += row.total;
      if (row.reason) downReasons[row.reason] += row.total;
    }
  }

  const blocker = await blockerFor(db, viewer, resource);
  const own = viewer ? await loadActiveVote(db, resource.id, viewer.id) : null;
  const signature = own ? await voteSignature(db, own.id) : null;
  return {
    up,
    down,
    ...(resource.termsPublishedAt &&
    resource.claimTripleId &&
    BYTES32.test(resource.claimTripleId) &&
    resource.authorshipTripleId
      ? {
          proof: {
            network: "intuition-testnet" as const,
            claimTripleId: resource.claimTripleId,
            againstTripleId: counterTripleId(resource.claimTripleId as Hex),
            authorshipTripleId: resource.authorshipTripleId,
            ...(resource.termsTxHash ? { txHash: resource.termsTxHash } : {}),
            publishedAt: resource.termsPublishedAt.toISOString(),
          },
        }
      : {}),
    downReasons,
    viewer: {
      canVote: blocker === undefined,
      ...(blocker ? { blocker } : {}),
      ...(own
        ? {
            vote: {
              value: own.value === 1 ? 1 : -1,
              ...(own.reason ? { reason: own.reason } : {}),
              ...(own.comment ? { comment: own.comment } : {}),
              updatedAt: own.updatedAt.toISOString(),
              ...(signature ? { signature } : {}),
            },
          }
        : {}),
    },
  };
}

type Tx = Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];


async function writeVoteEvent(tx: Tx, row: VoteRow) {
  const payload = {
    voteId: row.id,
    resourceId: row.resourceId,
    voterId: row.voterId,
    value: row.revokedAt ? null : row.value,
    at: (row.revokedAt ?? row.updatedAt).toISOString(),
  };
  await tx
    .insert(outboxEvents)
    .values({
      eventType: RESOURCE_VOTE_CHANGED,
      aggregateId: row.id,
      payload,
    })
    .onConflictDoUpdate({
      target: [outboxEvents.eventType, outboxEvents.aggregateId],
      set: { payload, processedAt: null, createdAt: sql`now()` },
    });
}

export function registerResourceVoteRoutes(
  app: FastifyInstance,
  db: AppDatabase | null,
  evaluateModeration: EvaluateModerationFn,
) {
  app.get(
    "/resources/:id/votes",
    async (request, reply): Promise<ResourceVotesResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const { id } = request.params as { id: string };
      const resource = await loadPublishedResource(db, id);
      if (!resource) {
        return reply.code(404).send({ error: "not_found" });
      }
      const viewer = await optionalViewer(db, request);
      return buildVotesResponse(db, resource, viewer);
    },
  );

  app.put(
    "/resources/:id/vote",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<ResourceVotesResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const parsed = castResourceVoteBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      const { id } = request.params as { id: string };
      const resource = await loadPublishedResource(db, id);
      if (!resource) {
        return reply.code(404).send({ error: "not_found" });
      }
      const viewer = await resolveViewer(db, request);
      if (!viewer) {
        return reply.code(401).send({ error: "unauthorized" });
      }
      if (viewer.id === resource.userId) {
        return reply.code(400).send({ error: "self_vote" });
      }
      if (!(await isEligibleVoter(db, viewer, resource.subjectId))) {
        return reply.code(403).send({ error: "not_eligible" });
      }

      const value = parsed.data.value;
      const reason = parsed.data.reason ?? null;
      const comment = parsed.data.comment?.trim() || null;

      const current = await loadActiveVote(db, resource.id, viewer.id);
      if (
        current &&
        current.value === value &&
        current.reason === reason &&
        current.comment === comment
      ) {
        return buildVotesResponse(db, resource, viewer);
      }

      const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const [recent] = await db
        .select({ value: count() })
        .from(resourceVotes)
        .where(
          and(
            eq(resourceVotes.voterId, viewer.id),
            gt(resourceVotes.updatedAt, since),
          ),
        );
      if ((recent?.value ?? 0) >= RESOURCE_VOTES_PER_DAY) {
        return reply.code(429).send({ error: "rate_limited" });
      }

      if (
        comment &&
        (await contentShouldBeFlagged(
          db,
          moderationContentFromFields([comment]),
          evaluateModeration,
        ))
      ) {
        return reply.code(422).send({ error: "comment_rejected" });
      }

      await db.transaction(async (tx) => {
        const now = new Date();
        const [row] = await tx
          .insert(resourceVotes)
          .values({
            resourceId: resource.id,
            voterId: viewer.id,
            value,
            reason,
            comment,
          })
          .onConflictDoUpdate({
            target: [resourceVotes.resourceId, resourceVotes.voterId],
            set: { value, reason, comment, updatedAt: now, revokedAt: null },
          })
          .returning();
        await writeVoteEvent(tx, row!);
        await syncVotePosition(tx, {
          voteId: row!.id,
          voterId: viewer.id,
          resource,
          value,
        });
        // Published before #216: its terms go on Intuition with its first vote.
        if (!resource.termsPublishedAt) await enqueueResourceTerms(tx, resource.id);
      });

      return buildVotesResponse(db, resource, viewer);
    },
  );

  app.delete(
    "/resources/:id/vote",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const { id } = request.params as { id: string };
      const resource = await loadPublishedResource(db, id);
      if (!resource) {
        return reply.code(404).send({ error: "not_found" });
      }
      const viewer = await resolveViewer(db, request);
      if (!viewer) {
        return reply.code(401).send({ error: "unauthorized" });
      }
      const current = await loadActiveVote(db, resource.id, viewer.id);
      if (!current) {
        return reply.code(404).send({ error: "not_found" });
      }

      await db.transaction(async (tx) => {
        const now = new Date();
        const [row] = await tx
          .update(resourceVotes)
          .set({ revokedAt: now, updatedAt: now })
          .where(eq(resourceVotes.id, current.id))
          .returning();
        await writeVoteEvent(tx, row!);
        await syncVotePosition(tx, {
          voteId: row!.id,
          voterId: viewer.id,
          resource,
          value: null,
        });
      });
      return reply.code(204).send();
    },
  );

  app.get(
    "/users/:id/resource-score",
    async (request, reply): Promise<UserResourceScoreResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const { id } = request.params as { id: string };
      if (!isUuid(id)) {
        return reply.code(404).send({ error: "user_not_found" });
      }
      const published = and(
        eq(resources.userId, id),
        eq(resources.status, "published"),
      );
      const [owned] = await db
        .select({ total: count() })
        .from(resources)
        .where(published);
      const rows = await db
        .select({ value: resourceVotes.value, total: count() })
        .from(resourceVotes)
        .innerJoin(resources, eq(resourceVotes.resourceId, resources.id))
        .where(and(published, isNull(resourceVotes.revokedAt)))
        .groupBy(resourceVotes.value);
      return {
        up: rows.find((row) => row.value === 1)?.total ?? 0,
        down: rows.find((row) => row.value === -1)?.total ?? 0,
        resources: owned?.total ?? 0,
      };
    },
  );
}
