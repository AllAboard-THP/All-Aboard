/**
 * Search for members by name (Docs/product/member-search.md, slice 1). Only the
 * people who agreed to appear, and the viewer's own crew.
 */
import { and, desc, eq, ne, or, sql } from "drizzle-orm";
import type { MemberSearchResponse, MemberSearchResult } from "@allaboard/types";

import type { AppDatabase } from "../db/client.js";
import { memberConnections, users } from "../db/schema.js";
import { memberColumns, pairState, toMember } from "../lib/connections.js";
import { loadSharedContexts } from "./message-requests.js";

/** Letters and digits, all words together. */
export const MEMBER_SEARCH_MIN = 2;
export const MEMBER_SEARCH_MAX = 100;
/** Results shown. There is no second page. */
export const MEMBER_SEARCH_LIMIT = 24;
/** Matches read to put the people the viewer knows first. */
const MATCHES_READ = 200;
export const MEMBER_SEARCHES_PER_MINUTE = 30;
export const MEMBER_SEARCHES_PER_DAY = 200;

/** The letters that Unicode does not split into a letter and an accent. */
const LETTERS: Readonly<Record<string, string>> = {
  ł: "l", ø: "o", đ: "d", ı: "i", ß: "ss", œ: "oe", æ: "ae",
};

/**
 * The words of a name, folded like the generated column `users.name_search`
 * (drizzle/0060_member_search.sql): lowercase, without accents.
 */
export function nameWords(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[łøđıßœæ]/g, (letter) => LETTERS[letter]!)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** The words to look for, or null when there is too little to go on. */
export function parseMemberSearch(raw: unknown): string[] | null {
  if (typeof raw !== "string") return null;
  const words = nameWords(raw.slice(0, MEMBER_SEARCH_MAX));
  return [...words.join("")].length >= MEMBER_SEARCH_MIN ? words : null;
}

const byName = new Intl.Collator("fr", { sensitivity: "base" });

export async function searchMembers(
  db: AppDatabase,
  viewerId: string,
  words: string[],
): Promise<MemberSearchResponse> {
  // Letters and digits only: nothing to escape.
  const query = words.map((word) => `${word}:*`).join(" & ");
  const connected = sql<boolean>`coalesce(${memberConnections.status} = 'accepted', false)`;
  const rows = await db
    .select({ member: memberColumns, connection: memberConnections })
    .from(users)
    .leftJoin(
      memberConnections,
      or(
        and(eq(memberConnections.requesterId, users.id), eq(memberConnections.recipientId, viewerId)),
        and(eq(memberConnections.recipientId, users.id), eq(memberConnections.requesterId, viewerId)),
      ),
    )
    .where(
      and(
        // Not in the Drizzle schema, so that no other query loads it.
        sql`${users}.name_search @@ to_tsquery('simple', ${query})`,
        ne(users.id, viewerId),
        or(eq(users.searchable, true), connected),
        sql`NOT EXISTS (
          SELECT 1 FROM user_blocks b
          WHERE (b.blocker_id = ${viewerId} AND b.blocked_id = ${users.id})
             OR (b.blocker_id = ${users.id} AND b.blocked_id = ${viewerId})
        )`,
      ),
    )
    .orderBy(desc(connected), users.fullName, users.id)
    .limit(MATCHES_READ);

  const contexts = await loadSharedContexts(db, viewerId, rows.map(({ member }) => member.id));
  const found = rows.map(({ member, connection }): MemberSearchResult => {
    const pair = pairState(connection, viewerId);
    const context = contexts.get(member.id);
    return {
      member: toMember(member),
      // A request the viewer set aside is not brought up again.
      connection: pair.state === "incoming" && pair.ignored ? "none" : pair.state,
      ...(context ? { context } : {}),
    };
  });
  /** The viewer's crew, then the people they share something with, then the others. */
  const rank = (result: MemberSearchResult) =>
    result.connection === "connected" ? 0
    : result.context ? 1
    : 2;
  found.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      byName.compare(a.member.displayName, b.member.displayName) ||
      a.member.id.localeCompare(b.member.id),
  );
  return {
    items: found.slice(0, MEMBER_SEARCH_LIMIT),
    pagination: {
      page: 1,
      limit: MEMBER_SEARCH_LIMIT,
      hasMore: found.length > MEMBER_SEARCH_LIMIT,
    },
  };
}
