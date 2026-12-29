/**
 * Message requests in the browser (through the BFF): the recipient's answer, the
 * requests set aside, and the socket event that tells the sender they can write.
 * Spec: Docs/product/connections.md (slice 1).
 */
import type {
  ConversationInboxItem,
  ConversationRequestAcceptedSocketEvent,
  SharedContext,
  UpdateConversationRequestBody,
  UpdateConversationRequestResponse,
} from "@allaboard/types";

import { throwFromApiResponse } from "@/lib/map-api-error";

/** Same limit as the API. */
export const MESSAGE_REQUEST_MAX_LENGTH = 500;

export async function answerMessageRequest(
  conversationId: string,
  status: UpdateConversationRequestBody["status"],
): Promise<UpdateConversationRequestResponse> {
  const res = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/request`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    credentials: "include",
    cache: "no-store",
    body: JSON.stringify({ status } satisfies UpdateConversationRequestBody),
  });
  const text = await res.text();
  if (!res.ok) throwFromApiResponse(res.status, text);
  return JSON.parse(text) as UpdateConversationRequestResponse;
}

export async function fetchIgnoredRequests(signal?: AbortSignal): Promise<ConversationInboxItem[]> {
  const res = await fetch("/api/conversations?requests=ignored", {
    credentials: "include",
    cache: "no-store",
    signal,
  });
  const text = await res.text();
  if (!res.ok) throwFromApiResponse(res.status, text);
  return (JSON.parse(text) as { items: ConversationInboxItem[] }).items;
}

export function parseRequestAcceptedEvent(
  value: unknown,
): ConversationRequestAcceptedSocketEvent | null {
  if (typeof value !== "object" || value === null) return null;
  const { type, conversationId } = value as Record<string, unknown>;
  return type === "conversation.request_accepted" && typeof conversationId === "string"
    ? { type, conversationId }
    : null;
}

export type RequestContextKey =
  | "requestContextProject"
  | "requestContextMission"
  | "requestContextTheyAnswered"
  | "requestContextIAnswered";

/** The `messages.*` text that says what the two share. */
export function requestContextKey(context: SharedContext): RequestContextKey {
  if (context.kind === "help") {
    return context.answeredBy === "them" ? "requestContextTheyAnswered" : "requestContextIAnswered";
  }
  return context.kind === "project" ? "requestContextProject" : "requestContextMission";
}
