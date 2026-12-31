import { inArray, sql } from "drizzle-orm";
import type {
  ConversationParticipantSummary,
  ConversationSearchHit,
  ConversationSearchHitSource,
  MessageKind,
} from "@allaboard/types";

import type { AppDatabase } from "../db/client.js";
import { conversationParticipants, users } from "../db/schema.js";
import { displayNameFromUser } from "../lib/user-mappers.js";

/**
 * #241 lot 3 — search the viewer's conversations: message text and captions,
 * annotations and their replies. French full text, accents folded.
 * Spec: Docs/product/messaging-essentials.md (section 3.2).
 */

/** Same lists as the generated columns in drizzle/0032_chat_search.sql (plus LIGATURES). */
export const ACCENTED = "àáâãäåçèéêëìíîïñòóôõöùúûüýÿ";
export const UNACCENTED = "aaaaaaceeeeiiiinooooouuuuyy";

export const SEARCH_QUERY_MIN = 2;
export const SEARCH_QUERY_MAX = 200;
export const SEARCH_PAGE_SIZE = 20;
export const SEARCH_EXCERPT_LENGTH = 200;

/** Ligatures expanded after the accents, like the migration. */
export const LIGATURES: Readonly<Record<string, string>> = { "œ": "oe", "æ": "ae" };

/** Lowercase, accents folded, ligatures expanded ("Œuvre" → "oeuvre"). */
export function foldText(text: string): string {
  let out = "";
  for (const char of text.toLowerCase()) {
    const at = ACCENTED.indexOf(char);
    out += at >= 0 ? UNACCENTED[at] : (LIGATURES[char] ?? char);
  }
  return out;
}

export function parseSearchQuery(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const q = raw.trim().replace(/\s+/g, " ");
  if (q.length < SEARCH_QUERY_MIN || q.length > SEARCH_QUERY_MAX) return null;
  return q;
}

/** Words of the query worth highlighting (letters and digits, 2+ characters). */
export function queryTerms(q: string): string[] {
  return [
    ...new Set(
      foldText(q)
        .split(/[^\p{L}\p{N}]+/u)
        .filter((word) => word.length >= 2 && !word.startsWith("-")),
    ),
  ];
}

/**
 * A word of the text matches a query term when, folded, it starts with the
 * term's first five characters (French stemming: "erreurs" ~ "erreur",
 * "envoyé" ~ "envoyer"), or equals a shorter term.
 */
function wordMatches(word: string, terms: string[]): boolean {
  return terms.some((term) => {
    if (term.length >= 5) return word.startsWith(term.slice(0, 5));
    if (term.length === 4) return word.startsWith(term);
    return word === term;
  });
}

/** Excerpt around the first match, with `[start, end)` ranges of matched words. */
export function buildExcerpt(
  text: string,
  terms: string[],
  maxLength = SEARCH_EXCERPT_LENGTH,
): { excerpt: string; highlights: Array<[number, number]> } {
  const clean = text.replace(/\s+/g, " ").trim();
  const ranges: Array<[number, number]> = [];
  for (const match of clean.matchAll(/[\p{L}\p{N}]+/gu)) {
    if (wordMatches(foldText(match[0]), terms)) {
      ranges.push([match.index!, match.index! + match[0].length]);
    }
  }
  if (clean.length <= maxLength) {
    return { excerpt: clean, highlights: ranges };
  }
  const first = ranges[0]?.[0] ?? 0;
  let start = Math.max(0, first - Math.floor(maxLength / 3));
  if (start + maxLength > clean.length) start = clean.length - maxLength;
  // Do not cut a word at the start.
  if (start > 0) {
    const space = clean.indexOf(" ", start);
    if (space !== -1 && space < first) start = space + 1;
  }
  const end = Math.min(clean.length, start + maxLength);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < clean.length ? "…" : "";
  const shift = prefix.length - start;
  return {
    excerpt: `${prefix}${clean.slice(start, end)}${suffix}`,
    highlights: ranges
      .filter(([s, e]) => s >= start && e <= end)
      .map(([s, e]) => [s + shift, e + shift]),
  };
}

type HitRow = {
  source: ConversationSearchHitSource;
  conversation_id: string;
  message_id: string;
  annotation_id: string | null;
  author_id: string;
  message_kind: MessageKind;
  body: string;
  created_at: Date | string;
};

export async function searchConversations(
  db: AppDatabase,
  viewerId: string,
  q: string,
  page: number,
): Promise<{ items: ConversationSearchHit[]; hasMore: boolean }> {
  const offset = (page - 1) * SEARCH_PAGE_SIZE;
  const folded = foldText(q);
  const result = await db.execute(sql`
    WITH query AS (SELECT websearch_to_tsquery('french', ${folded}) AS tsq),
    mine AS (
      -- Requests the viewer has not accepted are left out.
      SELECT conversation_id FROM conversation_participants
      WHERE user_id = ${viewerId} AND request_state = 'accepted'
    )
    SELECT * FROM (
      SELECT 'message' AS source, m.conversation_id, m.id AS message_id,
             NULL::uuid AS annotation_id, m.user_id AS author_id,
             m.message_kind::text AS message_kind, m.body, m.created_at
      FROM messages m, query
      WHERE m.conversation_id IN (SELECT conversation_id FROM mine)
        AND m.deleted_at IS NULL
        AND m.search_vector @@ query.tsq
      UNION ALL
      SELECT 'annotation', m.conversation_id, m.id, a.id, a.author_id,
             m.message_kind::text, a.body, a.created_at
      FROM message_annotations a
      JOIN messages m ON m.id = a.message_id, query
      WHERE m.conversation_id IN (SELECT conversation_id FROM mine)
        AND m.deleted_at IS NULL AND a.deleted_at IS NULL
        AND a.search_vector @@ query.tsq
      UNION ALL
      SELECT 'annotation_reply', m.conversation_id, m.id, a.id, r.author_id,
             m.message_kind::text, r.body, r.created_at
      FROM message_annotation_replies r
      JOIN message_annotations a ON a.id = r.annotation_id
      JOIN messages m ON m.id = a.message_id, query
      WHERE m.conversation_id IN (SELECT conversation_id FROM mine)
        AND m.deleted_at IS NULL AND a.deleted_at IS NULL AND r.deleted_at IS NULL
        AND r.search_vector @@ query.tsq
    ) hits
    ORDER BY created_at DESC
    LIMIT ${SEARCH_PAGE_SIZE + 1} OFFSET ${offset}
  `);
  const rows = result.rows as HitRow[];
  const hasMore = rows.length > SEARCH_PAGE_SIZE;
  const pageRows = rows.slice(0, SEARCH_PAGE_SIZE);
  if (pageRows.length === 0) return { items: [], hasMore: false };

  // Names: authors, and the other participant of each conversation.
  const conversationIds = [...new Set(pageRows.map((r) => r.conversation_id))];
  const participants = await db
    .select({
      conversationId: conversationParticipants.conversationId,
      user: users,
    })
    .from(conversationParticipants)
    .innerJoin(users, sql`${users.id} = ${conversationParticipants.userId}`)
    .where(inArray(conversationParticipants.conversationId, conversationIds));
  const other = new Map<string, ConversationParticipantSummary>();
  const names = new Map<string, string>();
  for (const { conversationId, user } of participants) {
    names.set(user.id, displayNameFromUser(user));
    if (user.id !== viewerId) {
      other.set(conversationId, {
        id: user.id,
        displayName: displayNameFromUser(user),
        avatarUrl: user.avatarUrl ?? undefined,
      });
    }
  }

  const terms = queryTerms(q);
  const items = pageRows.flatMap((row): ConversationSearchHit[] => {
    const peer = other.get(row.conversation_id);
    if (!peer) return [];
    const { excerpt, highlights } = buildExcerpt(row.body, terms);
    return [
      {
        conversationId: row.conversation_id,
        otherParticipant: peer,
        messageId: row.message_id,
        source: row.source,
        ...(row.annotation_id ? { annotationId: row.annotation_id } : {}),
        authorId: row.author_id,
        authorName: names.get(row.author_id) ?? "",
        messageKind: row.message_kind,
        createdAt: new Date(row.created_at).toISOString(),
        excerpt,
        highlights,
      },
    ];
  });
  return { items, hasMore };
}
