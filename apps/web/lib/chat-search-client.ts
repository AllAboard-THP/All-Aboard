/**
 * #241 lot 3 — search my conversations from the browser (BFF), and split an
 * excerpt into plain and highlighted parts without rendering HTML.
 */
import type {
  ConversationSearchHit,
  ConversationSearchResponse,
  MessagesListResponse,
} from "@allaboard/types";

import { throwFromApiResponse } from "@/lib/map-api-error";

export const SEARCH_MIN_LENGTH = 2;

export async function searchConversations(
  q: string,
  page = 1,
  signal?: AbortSignal,
): Promise<ConversationSearchResponse> {
  const params = new URLSearchParams({ q, page: String(page) });
  const res = await fetch(`/api/conversations/search?${params}`, {
    credentials: "include",
    cache: "no-store",
    signal,
  });
  const text = await res.text();
  if (!res.ok) throwFromApiResponse(res.status, text);
  return JSON.parse(text) as ConversationSearchResponse;
}

export type ExcerptPart = { text: string; match: boolean };

/** Excerpt split on the highlight ranges; ranges out of bounds are ignored. */
export function excerptParts(hit: Pick<ConversationSearchHit, "excerpt" | "highlights">): ExcerptPart[] {
  const parts: ExcerptPart[] = [];
  let at = 0;
  const ranges = [...hit.highlights]
    .filter(([s, e]) => s >= 0 && e <= hit.excerpt.length && s < e)
    .sort((a, b) => a[0] - b[0]);
  for (const [start, end] of ranges) {
    if (start < at) continue;
    if (start > at) parts.push({ text: hit.excerpt.slice(at, start), match: false });
    parts.push({ text: hit.excerpt.slice(start, end), match: true });
    at = end;
  }
  if (at < hit.excerpt.length) parts.push({ text: hit.excerpt.slice(at), match: false });
  return parts;
}

/** Thread link that opens on the hit. */
export function hitHref(hit: Pick<ConversationSearchHit, "conversationId" | "messageId">): string {
  return `/messages/${hit.conversationId}?message=${encodeURIComponent(hit.messageId)}`;
}

/** #241 lot 3: the page of messages just before `beforeId` ("load older"). */
export async function fetchOlderMessages(
  conversationId: string,
  beforeId: string,
  limit = 50,
): Promise<MessagesListResponse> {
  const params = new URLSearchParams({ before: beforeId, limit: String(limit) });
  return fetchMessages(conversationId, `?${params}`);
}

/** The newest page of messages, as the thread opens on it. */
export function fetchLatestMessages(conversationId: string): Promise<MessagesListResponse> {
  return fetchMessages(conversationId);
}

async function fetchMessages(conversationId: string, query = ""): Promise<MessagesListResponse> {
  const res = await fetch(
    `/api/conversations/${encodeURIComponent(conversationId)}/messages${query}`,
    { credentials: "include", cache: "no-store" },
  );
  const text = await res.text();
  if (!res.ok) throwFromApiResponse(res.status, text);
  return JSON.parse(text) as MessagesListResponse;
}

/** Older page first, without the messages already shown. */
export function prependOlder<T extends { id: string }>(current: T[], older: T[]): T[] {
  const shown = new Set(current.map((m) => m.id));
  return [...older.filter((m) => !shown.has(m.id)), ...current];
}
