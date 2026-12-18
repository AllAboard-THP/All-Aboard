/**
 * #241 — browser calls for message deletion, reports and blocks (through the
 * BFF), admin report handling, and the `message.deleted` socket event.
 * Spec: Docs/product/messaging-essentials.md (lot 1).
 */
import type {
  ChatMessage,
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
  method: "POST" | "PATCH" | "DELETE",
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
