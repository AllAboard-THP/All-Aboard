import { afterEach, describe, expect, it, vi } from "vitest";

import {
  fetchProject,
  fetchProjectInvitations,
  fetchProjects,
  fetchUserProjects,
} from "@/lib/api-server";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));

/** What the API sent before slice 9: no `contributors`. */
const older = { id: "p-1", title: "Bike map", skills: [], skillVouches: [], voteCount: 0 };

afterEach(() => vi.unstubAllGlobals());

const answer = (body: unknown, status = 200) =>
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(body, { status })));

describe("project reads while the API is one version behind the site", () => {
  it("reads a missing list as empty", async () => {
    answer({ item: older });
    const one = await fetchProject("p-1");
    expect(one.ok && [one.data.item.contributors, one.data.item.newContributors]).toEqual([[], []]);
    answer({ items: [older], page: 1, hasMore: false });
    const hub = await fetchProjects("token", "");
    expect(hub.ok && [hub.data.hasMore, hub.data.items[0]!.contributors]).toEqual([false, []]);
    expect(hub.ok && hub.data.items[0]!.openSpots).toEqual([]);
    answer({ items: [older] });
    const profile = await fetchUserProjects("u-1");
    expect(profile.ok && profile.data.items[0]!.contributors).toEqual([]);
    answer({ items: [{ project: { id: "p-1", title: "Bike map", summary: "A map." } }] });
    const invitations = await fetchProjectInvitations("token");
    expect(invitations.ok && invitations.data.items[0]!.project.skills).toEqual([]);
  });

  it("keeps what the API sends, and its errors", async () => {
    const bob = { id: "b", displayName: "Bob" };
    answer({ item: { ...older, contributors: [bob] } });
    const one = await fetchProject("p-1");
    expect(one.ok && one.data.item.contributors).toEqual([bob]);
    answer({ error: "project_not_found" }, 404);
    expect(await fetchProject("p-1")).toEqual({
      ok: false,
      error: "project_not_found",
      status: 404,
    });
  });
});
