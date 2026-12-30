import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import { conversationParticipants } from "../db/schema.js";

/**
 * Two members who already talk: neither has a message request to answer
 * (connections.md, slice 1). For tests about everything that comes after.
 */
export async function openConversation(
  db: Pick<NodePgDatabase<Record<string, unknown>>, "update">,
  conversationId: string,
): Promise<void> {
  await db
    .update(conversationParticipants)
    .set({ requestState: "accepted" })
    .where(eq(conversationParticipants.conversationId, conversationId));
}
