import { describe, expect, it } from "vitest";

import {
  buildProjectsQuery,
  parseProjectsSearchParams,
  projectsHref,
} from "@/lib/projects-search-params";

describe("projects search params", () => {
  it("defaults to recent, page 1, no skill", () => {
    expect(parseProjectsSearchParams({})).toEqual({ sort: "recent", page: 1 });
    expect(buildProjectsQuery({ sort: "recent", page: 1 })).toBe("");
  });

  it("keeps a valid sort, skill and page, and drops the rest", () => {
    expect(parseProjectsSearchParams({ sort: "top", skill: " typescript ", page: "3" })).toEqual({
      sort: "top",
      skill: "typescript",
      page: 3,
    });
    expect(parseProjectsSearchParams({ sort: "random", page: "-2" })).toEqual({
      sort: "recent",
      page: 1,
    });
    expect(projectsHref({ sort: "top", skill: "rails", page: 2 })).toBe(
      "/projects?sort=top&skill=rails&page=2",
    );
  });
});
