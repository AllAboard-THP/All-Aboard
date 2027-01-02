import { describe, it, expect } from "vitest";

import {
  buildFeedQueryString,
  feedHref,
  feedPageHref,
  FEED_DEFAULT_LIMIT,
  parseFeedPageSearchParams,
} from "@/lib/feed-search-params";

describe("parseFeedPageSearchParams", () => {
  it("defaults page and limit", () => {
    expect(parseFeedPageSearchParams({})).toEqual({
      page: 1,
      limit: FEED_DEFAULT_LIMIT,
    });
  });

  it("parses subject, tag, q, page, and limit", () => {
    expect(
      parseFeedPageSearchParams({
        subject: "Rails",
        tag: " Mentor ",
        q: " async ",
        page: "2",
        limit: "10",
      }),
    ).toEqual({
      subject: "rails",
      tag: "mentor",
      q: "async",
      page: 2,
      limit: 10,
    });
  });
});

describe("type of the feed", () => {
  const read = (raw: Record<string, string>) => parseFeedPageSearchParams(raw).type;

  it("is both unless said otherwise, and nothing to choose with a subject or a tag", () => {
    expect([read({}), read({ type: "all" }), read({ type: "news" })]).toEqual(
      Array(3).fill(undefined),
    );
    expect([read({ type: "requests" }), read({ type: "projects" })]).toEqual([
      "requests",
      "projects",
    ]);
    expect([
      read({ type: "projects", subject: "rails" }),
      read({ type: "projects", tag: "async" }),
    ]).toEqual([undefined, undefined]);
  });

  it("stays in the links, and `all` is only said to the API", () => {
    const params = { page: 1, limit: FEED_DEFAULT_LIMIT };
    expect(feedPageHref({ ...params, type: "projects", q: "map" }, 2)).toBe(
      "/feed?type=projects&q=map&page=2",
    );
    expect(feedHref(params)).toBe("/feed");
    const query = (more: object) =>
      buildFeedQueryString({ ...params, ...more }, { withProjects: true });
    expect(query({})).toBe("?type=all");
    expect(query({ type: "requests" })).toBe("?type=requests");
    expect(query({ subject: "rails" })).toBe("?subject=rails");
  });
});

describe("buildFeedQueryString", () => {
  it("includes widgets when requested", () => {
    expect(
      buildFeedQueryString({ page: 1, limit: FEED_DEFAULT_LIMIT }, {
        includeWidgets: true,
      }),
    ).toBe("?include=widgets");
  });

  it("serializes active filters and pagination", () => {
    expect(
      buildFeedQueryString({
        subject: "javascript",
        tag: "async",
        q: "promise",
        page: 3,
        limit: 10,
      }),
    ).toBe("?subject=javascript&tag=async&q=promise&page=3&limit=10");
  });
});

describe("feedHref", () => {
  it("returns feed path with query string", () => {
    expect(
      feedHref({
        page: 2,
        limit: FEED_DEFAULT_LIMIT,
        subject: "rails",
      }),
    ).toBe("/feed?subject=rails&page=2");
  });

  it("builds pagination links preserving filters", () => {
    const current = {
      page: 2,
      limit: FEED_DEFAULT_LIMIT,
      subject: "rails",
      q: "hooks",
    };
    expect(feedPageHref(current, 3)).toBe("/feed?subject=rails&q=hooks&page=3");
  });

  it("supports custom base path for subject pages", () => {
    expect(
      feedPageHref(
        { page: 2, limit: FEED_DEFAULT_LIMIT, subject: "javascript" },
        3,
        "/subjects/javascript",
      ),
    ).toBe("/subjects/javascript?subject=javascript&page=3");
  });

  it("reads a state, which belongs to requests", () => {
    const params = parseFeedPageSearchParams({ state: "Unanswered", type: "projects" });
    expect(params).toEqual({ state: "unanswered", page: 1, limit: FEED_DEFAULT_LIMIT });
    expect(buildFeedQueryString(params, { withProjects: true })).toBe("?state=unanswered");
    expect(parseFeedPageSearchParams({ state: "closed", type: "projects" })).toMatchObject({ type: "projects" });
    expect(parseFeedPageSearchParams({ state: ["open"] })).not.toHaveProperty("state");
  });

  it("keeps nothing beside the suggestions", () => {
    expect(
      parseFeedPageSearchParams({ state: "for_you", subject: "rails", tag: "x", q: "y", type: "projects", page: "2" }),
    ).toEqual({ state: "for_you", page: 2, limit: FEED_DEFAULT_LIMIT });
  });
});
