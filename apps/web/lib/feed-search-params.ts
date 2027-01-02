import type { FeedState } from "@allaboard/types";

export const FEED_DEFAULT_LIMIT = 15;

export const FEED_STATES = ["open", "unanswered", "urgent", "resolved"] as const satisfies readonly FeedState[];

/**
 * `for_you` is not a filter of the API: these requests come from
 * `GET /me/help-suggestions`, for a member who is signed in.
 */
export type FeedFilterState = FeedState | "for_you";

export type FeedPageParams = {
  /** Requests or projects alone (projects.md, slice 18). Absent: both. */
  type?: "requests" | "projects";
  subject?: string;
  tag?: string;
  /** State of the requests (help-requests.md). */
  state?: FeedFilterState;
  q?: string;
  page: number;
  limit: number;
};

/** A subject, a tag and a state belong to requests: the projects leave the list. */
export function listsRequestsOnly(params: Pick<FeedPageParams, "subject" | "tag" | "state">): boolean {
  return Boolean(params.subject || params.tag || params.state);
}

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
  const state = (["for_you", ...FEED_STATES] as const).find(
    (one) => one === pick("state")?.toLowerCase(),
  );
  return {
    ...(!listsRequestsOnly({ subject, tag, state }) && (type === "requests" || type === "projects") ? { type } : {}),
    // The suggestions are a list of their own: nothing narrows them.
    ...(state === "for_you" ? {} : { subject, tag, q: pick("q") }),
    ...(state ? { state } : {}),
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
  else if (options?.withProjects && !listsRequestsOnly(params)) searchParams.set("type", "all");
  if (params.subject) searchParams.set("subject", params.subject);
  if (params.tag) searchParams.set("tag", params.tag);
  if (params.state) searchParams.set("state", params.state);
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
