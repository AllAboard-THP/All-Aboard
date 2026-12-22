/**
 * Consumer of `project.terms_requested` (ADR 0011 §2c): creates a project's
 * terms on Intuition testnet at its first +1. Members deposit on
 * `(owner) contributedTo (project)`.
 *
 * Same flow as the resource terms consumer: Postgres is the source of truth,
 * ids are deterministic, so a retry only creates what is still missing.
 */
import { projectAtoms, projectTerms } from "@allaboard/blockchain";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { AppDatabase } from "../db/client.js";
import { outboxEvents, projects, projectVotes } from "../db/schema.js";
import type { IntuitionChain } from "./chain.js";
import { projectVotesOnChainEnabled } from "./config.js";
import {
  createMissingAtoms,
  createTripleIfMissing,
  markProcessed,
  MAX_PUBLISH_ATTEMPTS,
  publishBackoffMs,
} from "./certification-publisher.js";
import { syncProjectVotePosition } from "./project-vote-positions.js";
import type { IntuitionPublisherLog } from "./publisher.js";

export const PROJECT_TERMS_EVENT = "project.terms_requested" as const;

/** Transaction or database: callers enqueue inside their product transaction. */
type Db = Pick<AppDatabase, "insert">;

/**
 * Asks the publisher to create the project's terms (first +1). Reopening a
 * processed event is harmless: the consumer skips a project whose terms
 * exist. Does nothing while project votes on-chain are off.
 */
export async function enqueueProjectTerms(db: Db, projectId: string): Promise<void> {
  if (!projectVotesOnChainEnabled()) return;
  await db
    .insert(outboxEvents)
    .values({ eventType: PROJECT_TERMS_EVENT, aggregateId: projectId, payload: { id: projectId } })
    .onConflictDoUpdate({
      target: [outboxEvents.eventType, outboxEvents.aggregateId],
      set: { processedAt: null },
    });
}

/**
 * +1s given before the terms existed (or before member signing was on) get
 * their deposit queued once the terms exist. Idempotent.
 */
export async function queueExistingProjectVotes(
  db: AppDatabase,
  project: { id: string; ownerId: string },
): Promise<void> {
  const votes = await db
    .select({ id: projectVotes.id, voterId: projectVotes.voterId })
    .from(projectVotes)
    .where(and(eq(projectVotes.projectId, project.id), isNull(projectVotes.revokedAt)));
  for (const vote of votes) {
    await syncProjectVotePosition(db, { voteId: vote.id, voterId: vote.voterId, project, voted: true });
  }
}

export type ProjectPublishResult = {
  published: number;
  skippedDeleted: number;
  skippedAlreadyPublished: number;
  orphans: number;
  deferred: number;
  errors: number;
};

export async function processProjectEvents(
  db: AppDatabase,
  chain: IntuitionChain,
  options: {
    profileOrigin: string;
    log?: IntuitionPublisherLog;
    now?: () => Date;
    batchSize?: number;
    /** Restrict to these project ids (tests, admin replay). */
    onlyIds?: string[];
  },
): Promise<ProjectPublishResult> {
  const log = options.log ?? (() => {});
  const now = options.now ?? (() => new Date());
  const result: ProjectPublishResult = {
    published: 0,
    skippedDeleted: 0,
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
        eq(outboxEvents.eventType, PROJECT_TERMS_EVENT),
        isNull(outboxEvents.processedAt),
        options.onlyIds ? inArray(outboxEvents.aggregateId, options.onlyIds) : undefined,
      ),
    )
    .orderBy(asc(outboxEvents.createdAt))
    .limit(options.batchSize ?? 20);

  for (const event of pending) {
    const [project] = await db
      .select()
      .from(projects)
      .where(eq(projects.id, event.aggregateId))
      .limit(1);

    if (!project) {
      await markProcessed(db, event.id, now());
      result.orphans += 1;
      log("project_terms_orphan", { outboxId: event.id });
      continue;
    }
    // Deleted before the publisher ran: nobody can +1 it any more.
    if (project.deletedAt) {
      await markProcessed(db, event.id, now());
      result.skippedDeleted += 1;
      continue;
    }
    if (project.termsPublishedAt) {
      await queueExistingProjectVotes(db, project);
      await markProcessed(db, event.id, now());
      result.skippedAlreadyPublished += 1;
      continue;
    }
    if (project.publishAttempts >= MAX_PUBLISH_ATTEMPTS) {
      result.deferred += 1;
      continue;
    }
    if (project.nextPublishAt && project.nextPublishAt > now()) {
      result.deferred += 1;
      continue;
    }

    try {
      const terms = projectTerms({
        profileOrigin: options.profileOrigin,
        projectId: project.id,
        ownerId: project.ownerId,
      });
      await createMissingAtoms(chain, projectAtoms(terms));
      const claimTx = await createTripleIfMissing(chain, terms.claim);

      const publishedAt = now();
      await db
        .update(projects)
        .set({
          claimTripleId: terms.claim.id,
          // Null when the claim already existed on-chain (a retry after a lost receipt).
          termsTxHash: claimTx?.hash ?? project.termsTxHash,
          termsPublishedAt: publishedAt,
          publishError: null,
          nextPublishAt: null,
        })
        .where(eq(projects.id, project.id));
      await queueExistingProjectVotes(db, project);
      await markProcessed(db, event.id, publishedAt);
      result.published += 1;
      log("project_terms_published", {
        projectId: project.id,
        claimTripleId: terms.claim.id,
        txHash: claimTx?.hash ?? null,
      });
    } catch (err) {
      const attempts = project.publishAttempts + 1;
      const message = (err instanceof Error ? err.message : String(err)).slice(0, 500);
      await db
        .update(projects)
        .set({
          publishAttempts: attempts,
          publishError: message,
          nextPublishAt: new Date(now().getTime() + publishBackoffMs(attempts)),
        })
        .where(eq(projects.id, project.id));
      result.errors += 1;
      log("project_terms_error", { projectId: project.id, attempts, error: message });
    }
  }

  return result;
}
