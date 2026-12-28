/**
 * Consumer of `project_contributor.terms_requested` (ADR 0011 §2c, projects.md
 * slice 11): creates `(co-contributor) contributedTo (project)` on Intuition
 * testnet at the first +1 that includes them. Same flow as the project's own
 * terms: Postgres is the source of truth, ids are deterministic, and a retry
 * only creates what is still missing.
 */
import { projectContributorAtoms, projectContributorTerms } from "@allaboard/blockchain";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { AppDatabase } from "../db/client.js";
import { outboxEvents, projectContributors, projects } from "../db/schema.js";
import type { IntuitionChain } from "./chain.js";
import {
  createMissingAtoms,
  createTripleIfMissing,
  markProcessed,
  MAX_PUBLISH_ATTEMPTS,
  publishBackoffMs,
} from "./certification-publisher.js";
import type { ProjectPublishResult } from "./project-publisher.js";
import {
  openContributorPositions,
  PROJECT_CONTRIBUTOR_TERMS_EVENT,
} from "./project-team-positions.js";
import type { IntuitionPublisherLog } from "./publisher.js";

export type ProjectContributorPublishResult = ProjectPublishResult & {
  /** Off the team before the event was processed: nothing created. */
  skippedLeft: number;
};

export async function processProjectContributorEvents(
  db: AppDatabase,
  chain: IntuitionChain,
  options: {
    profileOrigin: string;
    log?: IntuitionPublisherLog;
    now?: () => Date;
    batchSize?: number;
    /** Restrict to these `project_contributors` ids (tests, admin replay). */
    onlyIds?: string[];
  },
): Promise<ProjectContributorPublishResult> {
  const log = options.log ?? (() => {});
  const now = options.now ?? (() => new Date());
  const result: ProjectContributorPublishResult = {
    published: 0,
    skippedDeleted: 0,
    skippedLeft: 0,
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
        eq(outboxEvents.eventType, PROJECT_CONTRIBUTOR_TERMS_EVENT),
        isNull(outboxEvents.processedAt),
        options.onlyIds ? inArray(outboxEvents.aggregateId, options.onlyIds) : undefined,
      ),
    )
    .orderBy(asc(outboxEvents.createdAt))
    .limit(options.batchSize ?? 20);

  for (const event of pending) {
    // Decided on the locked row: someone leaving or coming back waits, and an
    // event reopened by their return is not marked processed by mistake.
    const contributor = await db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(projectContributors)
        .where(eq(projectContributors.id, event.aggregateId))
        .for("no key update");
      if (!row) {
        await markProcessed(tx, event.id, now());
        result.orphans += 1;
        log("project_contributor_terms_orphan", { outboxId: event.id });
        return null;
      }
      const [project] = await tx
        .select({ deletedAt: projects.deletedAt })
        .from(projects)
        .where(eq(projects.id, row.projectId));
      if (!project || project.deletedAt) {
        await markProcessed(tx, event.id, now());
        result.skippedDeleted += 1;
        return null;
      }
      if (row.termsPublishedAt) {
        await openContributorPositions(tx, row.id);
        await markProcessed(tx, event.id, now());
        result.skippedAlreadyPublished += 1;
        return null;
      }
      if (row.status !== "accepted") {
        // Nothing spent: the project gets this claim back.
        await tx
          .update(projectContributors)
          .set({ termsRequestedAt: null })
          .where(eq(projectContributors.id, row.id));
        await markProcessed(tx, event.id, now());
        result.skippedLeft += 1;
        return null;
      }
      return row;
    });
    if (!contributor) continue;
    if (
      contributor.publishAttempts >= MAX_PUBLISH_ATTEMPTS ||
      (contributor.nextPublishAt && contributor.nextPublishAt > now())
    ) {
      result.deferred += 1;
      continue;
    }

    try {
      const terms = projectContributorTerms({
        profileOrigin: options.profileOrigin,
        projectId: contributor.projectId,
        contributorId: contributor.userId,
      });
      await createMissingAtoms(chain, projectContributorAtoms(terms));
      const claimTx = await createTripleIfMissing(chain, terms.claim);

      const publishedAt = now();
      await db.transaction(async (tx) => {
        await tx
          .update(projectContributors)
          .set({
            claimTripleId: terms.claim.id,
            // Null when the claim already existed on-chain (a retry after a lost receipt).
            termsTxHash: claimTx?.hash ?? contributor.termsTxHash,
            termsPublishedAt: publishedAt,
            publishError: null,
            nextPublishAt: null,
          })
          .where(eq(projectContributors.id, contributor.id));
        // +1s given before slice 11 get their deposit now. Nobody's if they left meanwhile.
        await openContributorPositions(tx, contributor.id);
        await markProcessed(tx, event.id, publishedAt);
      });
      result.published += 1;
      log("project_contributor_terms_published", {
        contributorId: contributor.id,
        projectId: contributor.projectId,
        claimTripleId: terms.claim.id,
        txHash: claimTx?.hash ?? null,
      });
    } catch (err) {
      const attempts = contributor.publishAttempts + 1;
      const message = (err instanceof Error ? err.message : String(err)).slice(0, 500);
      await db
        .update(projectContributors)
        .set({
          publishAttempts: attempts,
          publishError: message,
          nextPublishAt: new Date(now().getTime() + publishBackoffMs(attempts)),
        })
        .where(eq(projectContributors.id, contributor.id));
      result.errors += 1;
      log("project_contributor_terms_error", {
        contributorId: contributor.id,
        attempts,
        error: message,
      });
    }
  }

  return result;
}
