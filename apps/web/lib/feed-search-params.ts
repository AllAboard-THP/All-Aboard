export const FEED_DEFAULT_LIMIT = 15;

export type FeedPageParams = {
  /** Requests or projects alone (projects.md, slice 18). Absent: both. */
  type?: "requests" | "projects";
  subject?: string;
  tag?: string;
  q?: string;
  page: number;
  limit: number;
};

export function parseFeedPageSearchParams(
  searchParams: Record<string, string | string[] | undefined>,
): FeedPageParams {
  const pick = (key: string): string | undefined => {
    const value = searchParams[key];
    return typeof value === "string" && value.trim().length > 0
      ? value.trim()
      : undefined;
  };

  const pageRaw = pick("page");
  const limitRaw = pick("limit");
  const page = pageRaw
    ? Math.max(1, Number.parseInt(pageRaw, 10) || 1)
    : 1;
  const limit = limitRaw
    ? Math.min(
        100,
        Math.max(1, Number.parseInt(limitRaw, 10) || FEED_DEFAULT_LIMIT),
      )
    : FEED_DEFAULT_LIMIT;

  const subject = pick("subject")?.toLowerCase();
  const tag = pick("tag")?.toLowerCase();
  const type = pick("type");
  return {
    // A subject and a tag belong to requests: there is nothing left to choose.
    ...(!subject && !tag && (type === "requests" || type === "projects") ? { type } : {}),
    subject,
    tag,
    q: pick("q"),
    page,
    limit,
  };
}

export function buildFeedQueryString(
  params: FeedPageParams,
  options?: {
    includeWidgets?: boolean;
    withProjects?: boolean;
    /** For the API, whose own default is 100. An address leaves out the default of the site. */
    withLimit?: boolean;
  },
): string {
  const searchParams = new URLSearchParams();
  // The API lists requests alone unless asked: `all` is said to it, not in the address.
  if (params.type) searchParams.set("type", params.type);
  else if (options?.withProjects && !params.subject && !params.tag) searchParams.set("type", "all");
  if (params.subject) searchParams.set("subject", params.subject);
  if (params.tag) searchParams.set("tag", params.tag);
  if (params.q) searchParams.set("q", params.q);
  if (params.page > 1) searchParams.set("page", String(params.page));
  if (options?.withLimit || params.limit !== FEED_DEFAULT_LIMIT) {
    searchParams.set("limit", String(params.limit));
  }
  if (options?.includeWidgets) {
    searchParams.set("include", "widgets");
  }
  const query = searchParams.toString();
  return query.length > 0 ? `?${query}` : "";
}

const FEED_PATH = "/feed";

/** Path + query for next-intl `Link` (locale prefix added by router). */
export function feedHref(
  params: FeedPageParams,
  options?: { includeWidgets?: boolean; basePath?: string },
): string {
  const basePath = options?.basePath ?? FEED_PATH;
  const query = buildFeedQueryString(params, options);
  return query.length > 0 ? `${basePath}${query}` : basePath;
}

export function feedPageHref(
  current: FeedPageParams,
  page: number,
  basePath?: string,
): string {
  return feedHref({ ...current, page }, basePath ? { basePath } : undefined);
}
