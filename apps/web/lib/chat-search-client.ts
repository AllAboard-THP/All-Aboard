/**
 * #241 lot 3 — search my conversations from the browser (BFF), and split an
 * excerpt into plain and highlighted parts without rendering HTML.
 */
import type { ConversationSearchHit, ConversationSearchResponse } from "@allaboard/types";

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
