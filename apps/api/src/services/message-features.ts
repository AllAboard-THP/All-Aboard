import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type {
  ChatMessage,
  ChatMessageReaction,
  ChatMessageReplyExcerpt,
  ChatReactionEmoji,
  MessageKind,
} from "@allaboard/types";

import type { AppDatabase } from "../db/client.js";
import { messageReactions, messages, users } from "../db/schema.js";
import { displayNameFromUser } from "../lib/user-mappers.js";

/**
 * #241 lot 2 — edit, reply to a message, reactions.
 * Spec: Docs/product/messaging-essentials.md (section 2).
 */

/** Same order everywhere: the order the picker shows them. `❤️` is U+2764 U+FE0F. */
export const CHAT_REACTION_EMOJIS: readonly ChatReactionEmoji[] = [
  "👍",
  "❤️",
  "😂",
  "😮",
  "🙏",
  "✅",
];

export function isReactionEmoji(value: string): value is ChatReactionEmoji {
  return (CHAT_REACTION_EMOJIS as readonly string[]).includes(value);
}

export const REPLY_EXCERPT_LENGTH = 140;

export const updateMessageBodySchema = z
  .object({ body: z.string().trim().min(1).max(10_000) })
  .strict();

type MessageRow = typeof messages.$inferSelect;

function excerptOf(text: string | null): string | undefined {
  const trimmed = text?.trim();
  if (!trimmed) return undefined;
  return trimmed.length > REPLY_EXCERPT_LENGTH
    ? `${trimmed.slice(0, REPLY_EXCERPT_LENGTH).trimEnd()}…`
    : trimmed;
}

/** Excerpts of the quoted messages, by id. */
export async function loadReplyExcerpts(
  db: Pick<AppDatabase, "select">,
  ids: string[],
): Promise<Map<string, ChatMessageReplyExcerpt>> {
  const unique = [...new Set(ids)];
  const out = new Map<string, ChatMessageReplyExcerpt>();
  if (unique.length === 0) return out;
  const rows = await db
    .select({ message: messages, user: users })
    .from(messages)
    .innerJoin(users, eq(messages.userId, users.id))
    .where(inArray(messages.id, unique));
  for (const { message, user } of rows) {
    const deleted = Boolean(message.deletedAt);
    const excerpt = deleted ? undefined : excerptOf(message.body);
    out.set(message.id, {
      id: message.id,
      userId: message.userId,
      userName: displayNameFromUser(user),
      kind: message.messageKind as MessageKind,
      deleted,
      ...(excerpt ? { excerpt } : {}),
    });
  }
  return out;
}

/** Reactions per message, with `mine` for the viewer, in picker order. */
export async function loadReactions(
  db: Pick<AppDatabase, "select">,
  messageIds: string[],
  viewerId: string | undefined,
): Promise<Map<string, ChatMessageReaction[]>> {
  const out = new Map<string, ChatMessageReaction[]>();
  if (messageIds.length === 0) return out;
  const rows = await db
    .select({
      messageId: messageReactions.messageId,
      userId: messageReactions.userId,
      emoji: messageReactions.emoji,
    })
    .from(messageReactions)
    .where(inArray(messageReactions.messageId, messageIds))
    .orderBy(asc(messageReactions.createdAt));
  const byMessage = new Map<string, Map<string, ChatMessageReaction>>();
  for (const row of rows) {
    if (!isReactionEmoji(row.emoji)) continue;
    let byEmoji = byMessage.get(row.messageId);
    if (!byEmoji) {
      byEmoji = new Map();
      byMessage.set(row.messageId, byEmoji);
    }
    const current = byEmoji.get(row.emoji) ?? { emoji: row.emoji, count: 0, mine: false };
    current.count += 1;
    if (viewerId && row.userId === viewerId) current.mine = true;
    byEmoji.set(row.emoji, current);
  }
  for (const [messageId, byEmoji] of byMessage) {
    out.set(
      messageId,
      CHAT_REACTION_EMOJIS.flatMap((emoji) => {
        const reaction = byEmoji.get(emoji);
        return reaction ? [reaction] : [];
      }),
    );
  }
  return out;
}

/**
 * Adds `replyTo` and `reactions` to messages built by `rowToChatMessage`.
 * Deleted messages keep neither.
 */
export async function enrichChatMessages(
  db: Pick<AppDatabase, "select">,
  items: ChatMessage[],
  rows: MessageRow[],
  viewerId: string | undefined,
): Promise<void> {
  const rowById = new Map(rows.map((r) => [r.id, r]));
  const live = items.filter((m) => !m.deletedAt);
  const replyIds = live
    .map((m) => rowById.get(m.id)?.replyToMessageId)
    .filter((id): id is string => Boolean(id));
  const [excerpts, reactions] = await Promise.all([
    loadReplyExcerpts(db, replyIds),
    loadReactions(db, live.map((m) => m.id), viewerId),
  ]);
  for (const item of live) {
    const replyId = rowById.get(item.id)?.replyToMessageId;
    const excerpt = replyId ? excerpts.get(replyId) : undefined;
    if (excerpt) item.replyTo = excerpt;
    item.reactions = reactions.get(item.id) ?? [];
  }
}

export async function setReaction(
  db: AppDatabase,
  messageId: string,
  userId: string,
  emoji: ChatReactionEmoji,
  on: boolean,
): Promise<boolean> {
  if (on) {
    const inserted = await db
      .insert(messageReactions)
      .values({ messageId, userId, emoji })
      .onConflictDoNothing()
      .returning({ emoji: messageReactions.emoji });
    return inserted.length > 0;
  }
  const deleted = await db
    .delete(messageReactions)
    .where(
      and(
        eq(messageReactions.messageId, messageId),
        eq(messageReactions.userId, userId),
        eq(messageReactions.emoji, emoji),
      ),
    )
    .returning({ emoji: messageReactions.emoji });
  return deleted.length > 0;
}

/** Edits a text message in place; returns the updated row. */
export async function editTextMessage(
  db: AppDatabase,
  messageId: string,
  body: string,
): Promise<MessageRow> {
  const now = new Date();
  const [row] = await db
    .update(messages)
    .set({ body, editedAt: now, updatedAt: now })
    .where(eq(messages.id, messageId))
    .returning();
  return row!;
}
