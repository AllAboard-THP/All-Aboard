/** `/members?q=`, the search for members (Docs/product/member-search.md). */

/** Same limits as the API: letters and digits, all words together. */
const MIN_LETTERS = 2;
export const MEMBER_SEARCH_MAX = 100;

export function parseMemberSearchQuery(
  params: Record<string, string | string[] | undefined>,
): string {
  const raw = Array.isArray(params.q) ? params.q[0] : params.q;
  return (raw ?? "").trim().slice(0, MEMBER_SEARCH_MAX);
}

export function memberSearchHref(query: string): string {
  const q = query.trim();
  return q ? `/members?${new URLSearchParams({ q })}` : "/members";
}

/** Enough to search: spares a request the API would refuse. */
export function isMemberSearchReady(query: string): boolean {
  return (query.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= MIN_LETTERS;
}
