/** URL state of `/members`, the search for members (Docs/product/member-search.md). */

/** Same limits as the API: letters and digits, all words together. */
const MIN_LETTERS = 2;
export const MEMBER_SEARCH_MAX = 100;

export type MemberSearchParams = {
  /** A name. */
  q?: string;
  /** Skill slug. */
  skill?: string;
  /** Only with a skill: a search by name has one page. */
  page: number;
};

function first(value: string | string[] | undefined): string {
  return ((Array.isArray(value) ? value[0] : value) ?? "").trim();
}

export function parseMemberSearchParams(
  raw: Record<string, string | string[] | undefined>,
): MemberSearchParams {
  const q = first(raw.q).slice(0, MEMBER_SEARCH_MAX);
  const skill = first(raw.skill).slice(0, 100);
  const page = Number(first(raw.page));
  return {
    ...(q ? { q } : {}),
    ...(skill ? { skill } : {}),
    page: skill && Number.isInteger(page) && page >= 1 && page <= 1000 ? page : 1,
  };
}

/** Query string of the page, and of the API: defaults are left out. */
export function buildMemberSearchQuery({ q, skill, page }: MemberSearchParams): string {
  const qs = new URLSearchParams();
  if (q?.trim()) qs.set("q", q.trim());
  if (skill) qs.set("skill", skill);
  if (skill && page > 1) qs.set("page", String(page));
  const out = qs.toString();
  return out ? `?${out}` : "";
}

export function memberSearchHref(params: Partial<MemberSearchParams>): string {
  return `/members${buildMemberSearchQuery({ page: 1, ...params })}`;
}

/** Enough to search: spares a request the API would refuse. */
export function isMemberNameReady(name: string): boolean {
  return (name.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= MIN_LETTERS;
}
