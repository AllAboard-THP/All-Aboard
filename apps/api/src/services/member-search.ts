/**
 * Search for members by name, by skill, or both (Docs/product/member-search.md).
 * Only the people who agreed to appear, and the viewer's own crew.
 */
import { createHash } from "node:crypto";

import { and, desc, eq, inArray, ne, or, sql } from "drizzle-orm";
import type { MemberSearchResponse, MemberSearchResult } from "@allaboard/types";

import type { AppDatabase } from "../db/client.js";
import { memberConnections, users } from "../db/schema.js";
import { memberColumns, pairState, toMember } from "../lib/connections.js";
import { loadVouchers } from "../lib/project-team-votes.js";
import { loadSharedContexts } from "./message-requests.js";

/** Letters and digits, all words together. */
export const MEMBER_SEARCH_MIN = 2;
export const MEMBER_SEARCH_MAX = 100;
/** Results of a page. A search by name has only one. */
export const MEMBER_SEARCH_LIMIT = 24;
/** Matches read to put the people the viewer knows first: also the end of the pages. */
export const MEMBER_MATCHES_READ = 200;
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

/**
 * `?q=&skill=&page=`: a name, a skill or both. The error code otherwise. Pages
 * come with a skill: a long list of names asks for a more precise one.
 */
export function parseMemberSearchQuery(
  query: Record<string, unknown>,
): { words?: string[]; skill?: string; page: number } | "search_too_short" | "invalid_query" {
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const skill = text(query.skill) || undefined;
  const words = parseMemberSearch(query.q) ?? undefined;
  // With a skill, no name is fine. One letter is not.
  if (!words && (!skill || text(query.q))) return "search_too_short";
  const page = query.page === undefined ? 1 : Number(query.page);
  if (!Number.isInteger(page) || page < 1 || (page > 1 && !skill)) return "invalid_query";
  return { words, skill, page };
}

const byName = new Intl.Collator("fr", { sensitivity: "base" });

export type MemberSearch = {
  /** From `parseMemberSearch`. */
  words?: string[];
  /** Members whose profile already shows evidence for this skill. */
  skillId?: string;
  page?: number;
};

/**
 * Has evidence for the skill, as their profile shows it: a +1 from a member, a
 * +1 on a project, or a validated mission that asked for it.
 */
async function vouchedFor(db: AppDatabase, skillId: string) {
  const throughProjects = [
    ...new Set((await loadVouchers(db, null, [skillId])).map(({ userId }) => userId)),
  ];
  return or(
    sql`EXISTS (
      SELECT 1 FROM certifications c
      WHERE c.recipient_id = ${users.id} AND c.skill_id = ${skillId} AND c.revoked_at IS NULL
    )`,
    // A mission hidden by an admin no longer says what it was about.
    sql`EXISTS (
      SELECT 1 FROM experience_certifications e
      JOIN mission_skills s ON s.mission_id = e.mission_id AND s.skill_id = ${skillId}
      JOIN missions m ON m.id = e.mission_id AND m.hidden_at IS NULL
      WHERE e.recipient_id = ${users.id} AND e.revoked_at IS NULL
    )`,
    throughProjects.length > 0 ? inArray(users.id, throughProjects) : undefined,
  );
}

/**
 * A place in the list that changes every day and is the same for everyone. By
 * name, the same people would always come first; by +1s, it would be a ranking.
 */
const placeOfTheDay = (memberId: string, day: string) =>
  createHash("md5").update(`${memberId} ${day}`).digest("hex");

export async function searchMembers(
  db: AppDatabase,
  viewerId: string,
  { words, skillId, page = 1 }: MemberSearch,
  now = new Date(),
): Promise<MemberSearchResponse> {
  const day = now.toISOString().slice(0, 10);
  // Letters and digits only: nothing to escape.
  const query = words?.map((word) => `${word}:*`).join(" & ");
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
        query ? sql`${users}.name_search @@ to_tsquery('simple', ${query})` : undefined,
        skillId ? await vouchedFor(db, skillId) : undefined,
        ne(users.id, viewerId),
        or(eq(users.searchable, true), connected),
        sql`NOT EXISTS (
          SELECT 1 FROM user_blocks b
          WHERE (b.blocker_id = ${viewerId} AND b.blocked_id = ${users.id})
             OR (b.blocker_id = ${users.id} AND b.blocked_id = ${viewerId})
        )`,
      ),
    )
    // Past the limit, a search by skill keeps other people each day.
    .orderBy(
      desc(connected),
      query ? users.fullName : sql`md5(${users.id}::text || ' ' || ${day}::text)`,
      users.id,
    )
    .limit(MEMBER_MATCHES_READ);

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
  const inGroup =
    query ?
      (a: MemberSearchResult, b: MemberSearchResult) =>
        byName.compare(a.member.displayName, b.member.displayName) ||
        a.member.id.localeCompare(b.member.id)
    : (a: MemberSearchResult, b: MemberSearchResult) =>
        placeOfTheDay(a.member.id, day).localeCompare(placeOfTheDay(b.member.id, day));
  found.sort((a, b) => rank(a) - rank(b) || inGroup(a, b));
  const end = page * MEMBER_SEARCH_LIMIT;
  return {
    items: found.slice(end - MEMBER_SEARCH_LIMIT, end),
    pagination: { page, limit: MEMBER_SEARCH_LIMIT, hasMore: found.length > end },
  };
}
