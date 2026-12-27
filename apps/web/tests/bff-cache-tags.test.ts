import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { revalidateTag } from "next/cache";
import { cookies } from "next/headers";
import { POST as helpRequestApprove } from "@/app/api/admin/moderation/help-requests/[id]/approve/route";
import { POST as helpRequestReject } from "@/app/api/admin/moderation/help-requests/[id]/reject/route";
import { POST as responseApprove } from "@/app/api/admin/moderation/responses/[id]/approve/route";
import { POST as responseReject } from "@/app/api/admin/moderation/responses/[id]/reject/route";
import { POST as helpMentor } from "@/app/api/help-requests/[id]/help-mentor/route";
import { POST as like } from "@/app/api/help-requests/[id]/likes/route";
import {
  DELETE as responseDelete,
  PATCH as responsePatch,
} from "@/app/api/help-requests/[id]/responses/[responseId]/route";
import { POST as responseCreate } from "@/app/api/help-requests/[id]/responses/route";
import {
  DELETE as helpRequestDelete,
  PATCH as helpRequestPatch,
} from "@/app/api/help-requests/[id]/route";
import { POST as helpRequestCreate } from "@/app/api/help-requests/route";
import { POST as resourceApprove } from "@/app/api/mentor/resources/[id]/approve/route";
import { POST as resourceReject } from "@/app/api/mentor/resources/[id]/reject/route";
import { PATCH as reportHandle } from "@/app/api/admin/project-reports/[id]/route";
import { PATCH as applicationAnswer } from "@/app/api/projects/[id]/applications/[applicationId]/route";
import { DELETE as contributorRemove } from "@/app/api/projects/[id]/contributors/[userId]/route";
import { PATCH as contributionPatch } from "@/app/api/projects/[id]/contributors/me/route";
import { POST as contributorInvite } from "@/app/api/projects/[id]/contributors/route";
import {
  DELETE as projectDelete,
  PATCH as projectPatch,
} from "@/app/api/projects/[id]/route";
import { PATCH as spotPatch } from "@/app/api/projects/[id]/spots/[spotId]/route";
import { POST as spotCreate } from "@/app/api/projects/[id]/spots/route";
import {
  DELETE as updateDelete,
  PATCH as updatePatch,
} from "@/app/api/projects/[id]/updates/[updateId]/route";
import { POST as updatePost } from "@/app/api/projects/[id]/updates/route";
import { POST as projectCreate } from "@/app/api/projects/route";
import {
  DELETE as resourceDelete,
  PATCH as resourcePatch,
} from "@/app/api/resources/[id]/route";
import { POST as resourceCreate } from "@/app/api/resources/route";
import { PATCH as profilePatch } from "@/app/api/users/me/route";
import {
  fetchFeed,
  fetchHelpRequest,
  fetchResource,
  fetchResources,
  fetchSubjectBySlug,
  fetchSubjects,
} from "@/lib/api-server";

vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));

type Handler = (
  request: Request,
  context: {
    params: Promise<{
      id: string;
      responseId: string;
      userId: string;
      spotId: string;
      applicationId: string;
      updateId: string;
    }>;
  },
) => Promise<Response>;

const changes: Array<[name: string, handler: Handler, tags: string[]]> = [
  ["create a help request", helpRequestCreate, ["help-requests", "subjects"]],
  ["edit or resolve a help request", helpRequestPatch, ["help-requests", "subjects"]],
  ["delete a help request", helpRequestDelete, ["help-requests", "subjects"]],
  ["ask for a mentor", helpMentor, ["help-requests"]],
  ["like a help request", like, ["help-requests"]],
  ["reply", responseCreate, ["help-requests"]],
  ["edit a reply", responsePatch, ["help-requests"]],
  ["delete a reply", responseDelete, ["help-requests"]],
  ["approve a flagged help request", helpRequestApprove, ["help-requests"]],
  ["reject a flagged help request", helpRequestReject, ["help-requests", "subjects"]],
  ["approve a flagged reply", responseApprove, ["help-requests"]],
  ["reject a flagged reply", responseReject, ["help-requests"]],
  ["create a resource", resourceCreate, ["resources"]],
  ["edit a resource", resourcePatch, ["resources"]],
  ["delete a resource", resourceDelete, ["resources"]],
  ["approve a resource", resourceApprove, ["resources"]],
  ["reject a resource", resourceReject, ["resources"]],
  ["publish a project", projectCreate, ["projects"]],
  ["edit a project", projectPatch, ["help-requests", "projects"]],
  ["delete a project", projectDelete, ["help-requests", "projects"]],
  ["open a spot", spotCreate, ["projects"]],
  ["edit, close or reopen a spot", spotPatch, ["projects"]],
  ["answer an application", applicationAnswer, ["projects"]],
  ["invite a co-contributor", contributorInvite, ["projects"]],
  ["post an update", updatePost, ["projects"]],
  ["edit an update", updatePatch, ["projects"]],
  ["delete an update", updateDelete, ["projects"]],
  ["join or leave a project team", contributionPatch, ["help-requests", "projects"]],
  ["remove a co-contributor", contributorRemove, ["help-requests", "projects"]],
  ["handle a report, which can delete the project", reportHandle, ["help-requests", "projects"]],
  ["edit a profile", profilePatch, ["help-requests", "resources"]],
];

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  vi.mocked(revalidateTag).mockReset();
  vi.mocked(cookies).mockResolvedValue({
    get: () => ({ value: "jwt" }),
  } as unknown as Awaited<ReturnType<typeof cookies>>);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function send(handler: Handler): Promise<Response> {
  return handler(
    new Request("http://localhost/api", { method: "POST", body: "{}" }),
    {
      params: Promise.resolve({
        id: "id-1",
        responseId: "resp-1",
        userId: "user-1",
        spotId: "spot-1",
        applicationId: "application-1",
        updateId: "update-1",
      }),
    },
  );
}

describe("changes clear the cached reads they make out of date", () => {
  it.each(changes)("%s", async (_name, handler, tags) => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 200 }));
    expect((await send(handler)).status).toBe(200);
    expect(vi.mocked(revalidateTag).mock.calls.map(([tag]) => tag)).toEqual(tags);
  });

  it.each(changes)("%s: a refused change keeps the cache", async (_name, handler) => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 403 }));
    expect((await send(handler)).status).toBe(403);
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});

describe("cached reads", () => {
  it.each([
    ["feed", () => fetchFeed(), 60, "help-requests", "projects"],
    ["help request", () => fetchHelpRequest("id-1"), 60, "help-requests"],
    ["resources", () => fetchResources(), 60, "resources"],
    ["resource, for a visitor", () => fetchResource("id-1"), 60, "resources"],
    ["subjects", () => fetchSubjects(), 300, "subjects"],
    ["subject", () => fetchSubjectBySlug("react"), 300, "subjects"],
  ])("%s", async (_name, read, revalidate, ...tags) => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 200 }));
    await read();
    expect(fetchMock).toHaveBeenCalledWith(expect.any(String), {
      next: { revalidate, tags },
    });
  });

  it("asks the API for the page length of the site, not its default of 100", async () => {
    const urlOf = async (...args: Parameters<typeof fetchFeed>) => {
      fetchMock.mockReset().mockResolvedValueOnce(new Response("{}", { status: 200 }));
      await fetchFeed(...args);
      return new URL(fetchMock.mock.calls[0]![0] as string).search;
    };
    expect(await urlOf({ page: 1, limit: 15 }, { withProjects: true })).toBe(
      "?type=all&limit=15&include=widgets",
    );
    expect(await urlOf({ page: 2, limit: 15, subject: "rails" })).toBe(
      "?subject=rails&page=2&limit=15&include=widgets",
    );
  });

  it("reads a resource live for a member", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 200 }));
    await fetchResource("id-1", "jwt");
    expect(fetchMock).toHaveBeenCalledWith(expect.any(String), {
      headers: { authorization: "Bearer jwt" },
      cache: "no-store",
    });
  });
});
