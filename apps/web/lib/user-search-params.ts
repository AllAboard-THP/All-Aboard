import type { PublicUserTab } from "@allaboard/types";

export const PUBLIC_USER_DEFAULT_LIMIT = 10;

export type PublicUserPageParams = {
  tab: PublicUserTab;
  page: number;
  limit: number;
  /** Page of the "Crew" card, from 2 on (connections.md, slice 4). */
  crew?: number;
};

export function parsePublicUserSearchParams(
  searchParams: Record<string, string | string[] | undefined>,
): PublicUserPageParams {
  const pick = (key: string): string | undefined => {
    const value = searchParams[key];
    return typeof value === "string" && value.trim().length > 0
      ? value.trim()
      : undefined;
  };

  const tabRaw = pick("tab")?.toLowerCase();
  const tab: PublicUserTab = tabRaw === "responses" ? "responses" : "posts";
  const pageRaw = pick("page");
  const limitRaw = pick("limit");
  const page = pageRaw
    ? Math.max(1, Number.parseInt(pageRaw, 10) || 1)
    : 1;
  const limit = limitRaw
    ? Math.min(
        50,
        Math.max(1, Number.parseInt(limitRaw, 10) || PUBLIC_USER_DEFAULT_LIMIT),
      )
    : PUBLIC_USER_DEFAULT_LIMIT;

  const crew = Number.parseInt(pick("crew") ?? "", 10);

  return { tab, page, limit, ...(crew > 1 ? { crew } : {}) };
}

export function buildPublicUserQueryString(params: PublicUserPageParams): string {
  const searchParams = new URLSearchParams();
  if (params.tab !== "posts") searchParams.set("tab", params.tab);
  if (params.page > 1) searchParams.set("page", String(params.page));
  if (params.limit !== PUBLIC_USER_DEFAULT_LIMIT) {
    searchParams.set("limit", String(params.limit));
  }
  const qs = searchParams.toString();
  return qs.length > 0 ? `?${qs}` : "";
}

export function publicUserHref(
  userId: string,
  params: PublicUserPageParams,
): string {
  const query = buildPublicUserQueryString(params);
  // Only for the page: the API has its own route for the crew.
  const crew = params.crew && params.crew > 1 ? `${query ? "&" : "?"}crew=${params.crew}` : "";
  return `/users/${encodeURIComponent(userId)}${query}${crew}`;
}
