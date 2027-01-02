import { randomUUID } from "node:crypto";
import type { HelpRequestCreatedOutboxPayload } from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import { outboxEvents } from "../db/schema.js";

export const HELP_REQUEST_CREATED = "help_request.created" as const;
export const HELP_REQUEST_SUMMARY_REQUESTED =
  "help_request.summary_requested" as const;

export async function enqueueHelpRequestCreated(
  db: AppDatabase,
  payload: HelpRequestCreatedOutboxPayload,
): Promise<{ enqueued: boolean }> {
  const rows = await db
    .insert(outboxEvents)
    .values({
      eventType: HELP_REQUEST_CREATED,
      aggregateId: payload.id,
      payload,
    })
    .onConflictDoNothing({
      target: [outboxEvents.eventType, outboxEvents.aggregateId],
    })
    .returning({ id: outboxEvents.id });
  return { enqueued: rows.length > 0 };
}

/**
 * Asks for the summary of a resolved request, or for a new one: a request has
 * one event, opened again each time what the summary quotes has changed.
 */
export async function enqueueHelpRequestSummary(
  db: Pick<AppDatabase, "insert">,
  helpRequestId: string,
): Promise<void> {
  // `ask` tells the worker that it was asked again while it was writing.
  const payload = { id: helpRequestId, ask: randomUUID() };
  await db
    .insert(outboxEvents)
    .values({
      eventType: HELP_REQUEST_SUMMARY_REQUESTED,
      aggregateId: helpRequestId,
      payload,
    })
    .onConflictDoUpdate({
      target: [outboxEvents.eventType, outboxEvents.aggregateId],
      set: { processedAt: null, payload },
    });
}
