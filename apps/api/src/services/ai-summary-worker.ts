import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { AppDatabase } from "../db/client.js";
import { helpRequests, outboxEvents, responses } from "../db/schema.js";
import {
  createSummaryGenerator,
  type GenerateSummaryFn,
} from "../agent/summary.js";
import { isUuid } from "../auth/passkey/config.js";
import { displayNameFromUser } from "../lib/user-mappers.js";
import { HELP_REQUEST_SUMMARY_REQUESTED } from "../intuition/outbox.js";
import {
  authorProfileFor,
  loadAuthorProfiles,
  type AuthorProfile,
} from "./user-profile.js";

export type AiSummaryWorkerLog = (
  message: string,
  meta?: Record<string, unknown>,
) => void;

const DEFAULT_BATCH = 20;
const DEFAULT_POLL_MS = 5_000;

/**
 * Author name given to the summary. The summary is public, so an author without
 * an account never appears as an email address or a raw account id.
 */
function summaryAuthorName(authorId: string, author?: AuthorProfile): string {
  if (author) return author.displayName;
  if (isUuid(authorId)) return "Membre";
  return displayNameFromUser({ fullName: null, email: authorId });
}

export async function processPendingSummaryEvents(
  db: AppDatabase,
  options?: {
    batchSize?: number;
    generateSummary?: GenerateSummaryFn;
    log?: AiSummaryWorkerLog;
    now?: () => Date;
  },
): Promise<{ processed: number }> {
  const log = options?.log ?? (() => {});
  const now = options?.now ?? (() => new Date());
  const batchSize = options?.batchSize ?? DEFAULT_BATCH;
  const generateSummary =
    options?.generateSummary ?? createSummaryGenerator();

  const pending = await db
    .select()
    .from(outboxEvents)
    .where(
      and(
        eq(outboxEvents.eventType, HELP_REQUEST_SUMMARY_REQUESTED),
        isNull(outboxEvents.processedAt),
      ),
    )
    .orderBy(asc(outboxEvents.createdAt))
    .limit(batchSize);

  let processed = 0;

  for (const event of pending) {
    const helpRequestId = event.aggregateId;
    const [request] = await db
      .select()
      .from(helpRequests)
      .where(eq(helpRequests.id, helpRequestId))
      .limit(1);

    if (!request || request.status !== "resolved") {
      await db
        .update(outboxEvents)
        .set({ processedAt: now() })
        .where(eq(outboxEvents.id, event.id));
      processed += 1;
      continue;
    }

    // Replies under moderation are hidden from members: keep them out of the summary.
    const responseRows = await db
      .select({ id: responses.id, authorId: responses.authorId, body: responses.body })
      .from(responses)
      .where(
        and(
          eq(responses.helpRequestId, helpRequestId),
          eq(responses.flaggedForModeration, false),
        ),
      )
      .orderBy(asc(responses.createdAt));
    const authorProfiles = await loadAuthorProfiles(
      db,
      responseRows.map((row) => row.authorId),
    );

    const { summary } = await generateSummary({
      title: request.title,
      body: request.body,
      codeSnippet: request.codeSnippet ?? undefined,
      responses: responseRows.map((row) => ({
        authorName: summaryAuthorName(
          row.authorId,
          authorProfileFor(authorProfiles, row.authorId),
        ),
        body: row.body,
        ...(row.id === request.helpfulResponseId ? { helpful: true } : {}),
      })),
    });

    await db
      .update(helpRequests)
      .set({ aiSummary: summary, updatedAt: now() })
      .where(eq(helpRequests.id, helpRequestId));

    // Asked again meanwhile (another reply helped, a reply was deleted): the
    // event stays open, and the next run writes the summary once more.
    await db
      .update(outboxEvents)
      .set({ processedAt: now() })
      .where(
        and(
          eq(outboxEvents.id, event.id),
          sql`${outboxEvents.payload} = ${JSON.stringify(event.payload)}::jsonb`,
        ),
      );

    log("ai_summary_generated", { helpRequestId });
    processed += 1;
  }

  return { processed };
}

export type AiSummaryWorkerHandle = {
  stop: () => void;
};

export function isAiSummaryWorkerEnabled(): boolean {
  const raw = process.env.AI_SUMMARY_ENABLED?.trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes";
}

export function startAiSummaryWorker(
  db: AppDatabase,
  options?: { log?: AiSummaryWorkerLog; pollMs?: number },
): AiSummaryWorkerHandle | null {
  if (!isAiSummaryWorkerEnabled()) return null;

  const log = options?.log ?? ((message, meta) => {
    console.log(`[ai-summary-worker] ${message}`, meta ?? "");
  });
  const pollMs = options?.pollMs ?? DEFAULT_POLL_MS;

  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await processPendingSummaryEvents(db, { log });
    } catch (err) {
      log("ai_summary_worker_error", {
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      running = false;
    }
  };

  void tick();
  const timer = setInterval(() => {
    void tick();
  }, pollMs);
  timer.unref?.();

  return { stop: () => clearInterval(timer) };
}
