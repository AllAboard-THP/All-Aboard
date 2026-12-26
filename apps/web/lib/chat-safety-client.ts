/**
 * #241 — browser calls for message deletion, reports and blocks (through the
 * BFF), admin report handling, and the `message.deleted` socket event.
 * Spec: Docs/product/messaging-essentials.md (lot 1).
 */
import type {
  ChatMessage,
  ChatReactionEmoji,
  ConversationReadSocketEvent,
  ConversationTypingSocketEvent,
  MessageReactionsResponse,
  MessageReactionsSocketEvent,
  MessageUpdatedSocketEvent,
  UpdateMessageResponse,
  CreateChatReportBody,
  CreateChatReportResponse,
  DeleteMessageResponse,
  MessageDeletedSocketEvent,
  UpdateAdminChatReportBody,
  UpdateAdminChatReportResponse,
  UserBlockResponse,
} from "@allaboard/types";

import { throwFromApiResponse } from "@/lib/map-api-error";

async function request<T>(
  url: string,
  method: "POST" | "PATCH" | "PUT" | "DELETE",
  body?: unknown,
): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: "include",
    cache: "no-store",
    ...(body === undefined
      ? {}
      : {
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
  });
  const text = await res.text();
  if (!res.ok) {
    throwFromApiResponse(res.status, text);
  }
  return JSON.parse(text) as T;
}

export function deleteChatMessage(
  conversationId: string,
  messageId: string,
): Promise<DeleteMessageResponse> {
  return request(
    `/api/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`,
    "DELETE",
  );
}

export function reportInConversation(
  conversationId: string,
  body: CreateChatReportBody,
): Promise<CreateChatReportResponse> {
  return request(
    `/api/conversations/${encodeURIComponent(conversationId)}/reports`,
    "POST",
    body,
  );
}

export function blockChatUser(userId: string): Promise<UserBlockResponse> {
  return request(`/api/users/${encodeURIComponent(userId)}/block`, "POST");
}

export function unblockChatUser(userId: string): Promise<UserBlockResponse> {
  return request(`/api/users/${encodeURIComponent(userId)}/block`, "DELETE");
}

export function updateAdminChatReport(
  reportId: string,
  body: UpdateAdminChatReportBody,
): Promise<UpdateAdminChatReportResponse> {
  return request(
    `/api/admin/chat-reports/${encodeURIComponent(reportId)}`,
    "PATCH",
    body,
  );
}

/** `{ type: "message.deleted", … }` from the conversation socket, or null. */
export function parseMessageDeletedEvent(value: unknown): MessageDeletedSocketEvent | null {
  if (typeof value !== "object" || value === null) return null;
  const o = value as Record<string, unknown>;
  if (
    o.type !== "message.deleted" ||
    typeof o.conversationId !== "string" ||
    typeof o.messageId !== "string" ||
    typeof o.deletedAt !== "string"
  ) {
    return null;
  }
  return {
    type: "message.deleted",
    conversationId: o.conversationId,
    messageId: o.messageId,
    deletedAt: o.deletedAt,
  };
}

/** The placeholder of a deleted message: same place, author and time, no content. */
export function asDeletedMessage<T extends ChatMessage>(message: T, deletedAt: string): T {
  const rest: T = { ...message, deletedAt };
  delete rest.body;
  delete rest.attachment;
  delete rest.annotationCount;
  delete rest.unreadAnnotationCount;
  return rest;
}

const REPLY_EXCERPT_LENGTH = 140;

/** The start of a quoted message, cut as the API does. */
export function replyExcerpt(body: string | undefined): string | undefined {
  const text = body?.trim();
  if (!text) return undefined;
  return text.length > REPLY_EXCERPT_LENGTH
    ? `${text.slice(0, REPLY_EXCERPT_LENGTH).trimEnd()}…`
    : text;
}

/** Deletes a message from the list, and its text from the replies that quote it. */
export function applyMessageDeletion<T extends ChatMessage>(
  messages: T[],
  messageId: string,
  deletedAt: string,
): T[] {
  return messages.map((message) => {
    if (message.id === messageId) return asDeletedMessage(message, deletedAt);
    if (message.replyTo?.id !== messageId) return message;
    return { ...message, replyTo: { ...message.replyTo, excerpt: undefined, deleted: true } };
  });
}

/** Edits a message in the list, and in the replies that quote it. */
export function applyMessageEdit<T extends ChatMessage>(
  messages: T[],
  item: Pick<ChatMessage, "id" | "body" | "editedAt">,
): T[] {
  return messages.map((message) => {
    if (message.id === item.id) return { ...message, body: item.body, editedAt: item.editedAt };
    if (message.replyTo?.id !== item.id) return message;
    return { ...message, replyTo: { ...message.replyTo, excerpt: replyExcerpt(item.body) } };
  });
}

// #241 lot 2 — edit, reactions, and the matching socket events.

export const CHAT_REACTION_EMOJIS: readonly ChatReactionEmoji[] = [
  "👍",
  "❤️",
  "😂",
  "😮",
  "🙏",
  "✅",
];

function isReactionEmoji(value: unknown): value is ChatReactionEmoji {
  return typeof value === "string" && (CHAT_REACTION_EMOJIS as readonly string[]).includes(value);
}

function messagePath(conversationId: string, messageId: string): string {
  return `/api/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`;
}

export function editChatMessage(
  conversationId: string,
  messageId: string,
  body: string,
): Promise<UpdateMessageResponse> {
  return request(messagePath(conversationId, messageId), "PATCH", { body });
}

export function setChatReaction(
  conversationId: string,
  messageId: string,
  emoji: ChatReactionEmoji,
  on: boolean,
): Promise<MessageReactionsResponse> {
  return request(
    `${messagePath(conversationId, messageId)}/reactions/${encodeURIComponent(emoji)}`,
    on ? "PUT" : "DELETE",
  );
}

export function parseMessageUpdatedEvent(value: unknown): MessageUpdatedSocketEvent | null {
  if (typeof value !== "object" || value === null) return null;
  const o = value as Record<string, unknown>;
  if (o.type !== "message.updated" || typeof o.conversationId !== "string") return null;
  const item = o.item as Record<string, unknown> | null;
  if (
    typeof item !== "object" ||
    item === null ||
    typeof item.id !== "string" ||
    (item.body !== undefined && typeof item.body !== "string") ||
    (item.editedAt !== undefined && typeof item.editedAt !== "string")
  ) {
    return null;
  }
  return { type: "message.updated", conversationId: o.conversationId, item: item as ChatMessage };
}

export function parseMessageReactionsEvent(value: unknown): MessageReactionsSocketEvent | null {
  if (typeof value !== "object" || value === null) return null;
  const o = value as Record<string, unknown>;
  if (
    o.type !== "message.reactions" ||
    typeof o.conversationId !== "string" ||
    typeof o.messageId !== "string" ||
    typeof o.userId !== "string" ||
    !isReactionEmoji(o.emoji) ||
    typeof o.added !== "boolean" ||
    !Array.isArray(o.counts)
  ) {
    return null;
  }
  const counts = o.counts.filter(
    (c): c is { emoji: ChatReactionEmoji; count: number } =>
      typeof c === "object" &&
      c !== null &&
      isReactionEmoji((c as { emoji?: unknown }).emoji) &&
      typeof (c as { count?: unknown }).count === "number",
  );
  return {
    type: "message.reactions",
    conversationId: o.conversationId,
    messageId: o.messageId,
    userId: o.userId,
    emoji: o.emoji,
    added: o.added,
    counts: counts.map(({ emoji, count }) => ({ emoji, count })),
  };
}

export function parseConversationReadEvent(value: unknown): ConversationReadSocketEvent | null {
  if (typeof value !== "object" || value === null) return null;
  const o = value as Record<string, unknown>;
  if (
    o.type !== "conversation.read" ||
    typeof o.conversationId !== "string" ||
    typeof o.userId !== "string" ||
    typeof o.lastReadAt !== "string"
  ) {
    return null;
  }
  return {
    type: "conversation.read",
    conversationId: o.conversationId,
    userId: o.userId,
    lastReadAt: o.lastReadAt,
  };
}

export function parseConversationTypingEvent(value: unknown): ConversationTypingSocketEvent | null {
  if (typeof value !== "object" || value === null) return null;
  const o = value as Record<string, unknown>;
  if (
    o.type !== "conversation.typing" ||
    typeof o.conversationId !== "string" ||
    typeof o.userId !== "string"
  ) {
    return null;
  }
  return { type: "conversation.typing", conversationId: o.conversationId, userId: o.userId };
}

/**
 * New reactions of a message from a socket event: counts from the server,
 * `mine` kept from local state, flipped when the viewer made the change.
 */
export function applyReactionEvent(
  current: ChatMessage["reactions"],
  event: MessageReactionsSocketEvent,
  viewerId: string,
): NonNullable<ChatMessage["reactions"]> {
  const mineBefore = new Set((current ?? []).filter((r) => r.mine).map((r) => r.emoji));
  if (event.userId === viewerId) {
    if (event.added) mineBefore.add(event.emoji);
    else mineBefore.delete(event.emoji);
  }
  return event.counts
    .filter((c) => c.count > 0)
    .map((c) => ({ emoji: c.emoji, count: c.count, mine: mineBefore.has(c.emoji) }));
}
