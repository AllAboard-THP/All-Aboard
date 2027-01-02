import { describe, expect, it } from "vitest";

import {
  buildMissionsQuery,
  missionsHref,
  parseMissionsSearchParams,
} from "@/lib/missions-search-params";

describe("missions search params", () => {
  it("keeps only known kinds and the completed status", () => {
    expect(parseMissionsSearchParams({ kind: "hackathon", status: "completed" })).toEqual({
      kind: "hackathon",
      status: "completed",
    });
    expect(parseMissionsSearchParams({ kind: "job", status: "cancelled" })).toEqual({});
    expect(parseMissionsSearchParams({ kind: ["freelance", "x"] })).toEqual({ kind: "freelance" });
  });

  it("builds the upstream query and the page link", () => {
    expect(buildMissionsQuery({})).toBe("");
    expect(buildMissionsQuery({ kind: "freelance" })).toBe("?kind=freelance");
    expect(missionsHref({ kind: "hackathon", status: "completed" })).toBe(
      "/missions?kind=hackathon&status=completed",
    );
  });

  it("keeps the remote filter, and no other place", () => {
    const params = parseMissionsSearchParams({ where: "remote", skill: "react", status: "completed" });
    expect(params).toEqual({ where: "remote", skill: "react", status: "completed" });
    expect(missionsHref(params)).toBe("/missions?status=completed&skill=react&where=remote");
    expect(missionsHref({ ...params, where: undefined })).toBe(
      "/missions?status=completed&skill=react",
    );
    expect(parseMissionsSearchParams({ where: "lyon" })).toEqual({});
  });

  it("keeps the skill with the other filters", () => {
    const params = parseMissionsSearchParams({ skill: " react ", kind: "freelance" });
    expect(params).toEqual({ skill: "react", kind: "freelance" });
    expect(missionsHref(params)).toBe("/missions?kind=freelance&skill=react");
    expect(parseMissionsSearchParams({ skill: " " })).toEqual({});
  });
});
