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

  it("keeps the looking for help filter with the others", () => {
    const params = parseProjectsSearchParams({ help: "1", skill: "react", sort: "top" });
    expect(params).toEqual({ sort: "top", skill: "react", help: true, page: 1 });
    expect(projectsHref(params)).toBe("/projects?sort=top&skill=react&help=1");
    expect(parseProjectsSearchParams({ help: "yes" })).toEqual({ sort: "recent", page: 1 });
  });

  it("keeps the open spots filter with the others", () => {
    const params = parseProjectsSearchParams({ spots: "1", help: "1", skill: "react", page: "2" });
    expect(params).toEqual({ sort: "recent", skill: "react", help: true, spots: true, page: 2 });
    expect(projectsHref(params)).toBe("/projects?skill=react&help=1&spots=1&page=2");
    expect(parseProjectsSearchParams({ spots: "yes" })).toEqual({ sort: "recent", page: 1 });
  });
});
