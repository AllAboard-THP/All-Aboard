/**
 * Consumer of `resource.published` (ADR 0011 §2b, #216): creates the terms of
 * a published resource on Intuition testnet. Members vote on
 * `(resource) hasTag (useful)` (a +1 deposits in its vault, a -1 in its
 * counter vault); `(resource) authoredBy (author)` records who wrote it.
 *
 * Same flow as the skill +1 consumer: Postgres is the source of truth, ids
 * are deterministic, so a retry only creates what is still missing on-chain.
 */
import { resourceAtoms, resourceTerms } from "@allaboard/blockchain";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { AppDatabase } from "../db/client.js";
import { outboxEvents, resources, resourceVotes } from "../db/schema.js";
import { syncVotePosition } from "./resource-vote-positions.js";
import type { IntuitionChain } from "./chain.js";
import { resourceVotesOnChainEnabled } from "./config.js";
import {
  createMissingAtoms,
  createTripleIfMissing,
  markProcessed,
  MAX_PUBLISH_ATTEMPTS,
  publishBackoffMs,
} from "./certification-publisher.js";
import type { IntuitionPublisherLog } from "./publisher.js";

export const RESOURCE_PUBLISHED_EVENT = "resource.published" as const;

/** Transaction or database: callers enqueue inside their product transaction. */
type Db = Pick<AppDatabase, "insert">;

/**
 * Asks the publisher to create the resource's terms. Called when a resource
 * becomes published (mentor approval, or created by a mentor), and on its
 * first vote for resources published before #216. Reopens a processed event,
 * which is harmless: the consumer skips a resource whose terms exist.
 * Does nothing while resource votes on-chain are off.
 */
export async function enqueueResourceTerms(db: Db, resourceId: string): Promise<void> {
  if (!resourceVotesOnChainEnabled()) return;
  await db
    .insert(outboxEvents)
    .values({
      eventType: RESOURCE_PUBLISHED_EVENT,
      aggregateId: resourceId,
      payload: { id: resourceId },
    })
    .onConflictDoUpdate({
      target: [outboxEvents.eventType, outboxEvents.aggregateId],
      set: { processedAt: null },
    });
}

/**
 * Votes given before the resource had terms (or before member signing was
 * on) get their deposit queued once the terms exist. Idempotent: a vote whose
 * position is already queued or signed is left alone.
 */
export async function queueExistingVotes(
  db: AppDatabase,
  resource: { id: string; userId: string },
): Promise<void> {
  const votes = await db
    .select({ id: resourceVotes.id, voterId: resourceVotes.voterId, value: resourceVotes.value })
    .from(resourceVotes)
    .where(and(eq(resourceVotes.resourceId, resource.id), isNull(resourceVotes.revokedAt)));
  for (const vote of votes) {
    await syncVotePosition(db, { voteId: vote.id, voterId: vote.voterId, resource, value: vote.value });
  }
}

export type ResourcePublishResult = {
  published: number;
  skippedNotPublished: number;
  skippedAlreadyPublished: number;
  orphans: number;
  deferred: number;
  errors: number;
};

export async function processResourceEvents(
  db: AppDatabase,
  chain: IntuitionChain,
  options: {
    profileOrigin: string;
    log?: IntuitionPublisherLog;
    now?: () => Date;
    batchSize?: number;
    /** Restrict to these resource ids (tests, admin replay). */
    onlyIds?: string[];
  },
): Promise<ResourcePublishResult> {
  const log = options.log ?? (() => {});
  const now = options.now ?? (() => new Date());
  const result: ResourcePublishResult = {
    published: 0,
    skippedNotPublished: 0,
    skippedAlreadyPublished: 0,
    orphans: 0,
    deferred: 0,
    errors: 0,
  };

  const pending = await db
    .select()
    .from(outboxEvents)
    .where(
      and(
        eq(outboxEvents.eventType, RESOURCE_PUBLISHED_EVENT),
        isNull(outboxEvents.processedAt),
        options.onlyIds ? inArray(outboxEvents.aggregateId, options.onlyIds) : undefined,
      ),
    )
    .orderBy(asc(outboxEvents.createdAt))
    .limit(options.batchSize ?? 20);

  for (const event of pending) {
    const [resource] = await db
      .select()
      .from(resources)
      .where(eq(resources.id, event.aggregateId))
      .limit(1);

    if (!resource) {
      await markProcessed(db, event.id, now());
      result.orphans += 1;
      log("resource_terms_orphan", { outboxId: event.id });
      continue;
    }
    // Rejected or deleted before the publisher ran: nothing to vote on.
    if (resource.status !== "published") {
      await markProcessed(db, event.id, now());
      result.skippedNotPublished += 1;
      continue;
    }
    if (resource.termsPublishedAt) {
      await queueExistingVotes(db, resource);
      await markProcessed(db, event.id, now());
      result.skippedAlreadyPublished += 1;
      continue;
    }
    if (resource.publishAttempts >= MAX_PUBLISH_ATTEMPTS) {
      result.deferred += 1;
      continue;
    }
    if (resource.nextPublishAt && resource.nextPublishAt > now()) {
      result.deferred += 1;
      continue;
    }

    try {
      const terms = resourceTerms({
        profileOrigin: options.profileOrigin,
        resourceId: resource.id,
        authorId: resource.userId,
      });

      await createMissingAtoms(chain, resourceAtoms(terms));
      await createTripleIfMissing(chain, terms.claim);
      const authorshipTx = await createTripleIfMissing(chain, terms.authorship);

      const publishedAt = now();
      await db
        .update(resources)
        .set({
          claimTripleId: terms.claim.id,
          authorshipTripleId: terms.authorship.id,
          // Null when the authorship already existed on-chain (a retry after a lost receipt).
          termsTxHash: authorshipTx?.hash ?? resource.termsTxHash,
          termsPublishedAt: publishedAt,
          publishError: null,
          nextPublishAt: null,
        })
        .where(eq(resources.id, resource.id));
      await queueExistingVotes(db, resource);
      await markProcessed(db, event.id, publishedAt);
      result.published += 1;
      log("resource_terms_published", {
        resourceId: resource.id,
        claimTripleId: terms.claim.id,
        authorshipTripleId: terms.authorship.id,
        txHash: authorshipTx?.hash ?? null,
      });
    } catch (err) {
      const attempts = resource.publishAttempts + 1;
      const message = (err instanceof Error ? err.message : String(err)).slice(0, 500);
      await db
        .update(resources)
        .set({
          publishAttempts: attempts,
          publishError: message,
          nextPublishAt: new Date(now().getTime() + publishBackoffMs(attempts)),
        })
        .where(eq(resources.id, resource.id));
      result.errors += 1;
      log("resource_terms_error", { resourceId: resource.id, attempts, error: message });
    }
  }

  return result;
}
