/**
 * Browser calls to the projects BFF (`/api/projects/*`, Docs/product/projects.md).
 * Errors throw {@link ApiRequestError} so forms can map them to `errors.*`.
 */
import type {
  CreateProjectBody,
  ProjectReadmeResponse,
  ProjectResponse,
  ProjectTeamResponse,
  ProjectVoteResponse,
  UpdateMyContributionBody,
  UpdateProjectBody,
} from "@allaboard/types";

import { throwFromApiResponse } from "@/lib/map-api-error";

function projectPath(id: string): string {
  return `/api/projects/${encodeURIComponent(id)}`;
}

async function sendJson<T>(url: string, method: "POST" | "PATCH", body: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throwFromApiResponse(res.status, text);
  }
  return JSON.parse(text) as T;
}

export function createProject(body: CreateProjectBody): Promise<ProjectResponse> {
  return sendJson("/api/projects", "POST", body);
}

export function updateProject(id: string, body: UpdateProjectBody): Promise<ProjectResponse> {
  return sendJson(projectPath(id), "PATCH", body);
}

/** README of a public GitHub repository, for the form. Nothing is saved. */
export async function fetchProjectReadme(repoUrl: string): Promise<ProjectReadmeResponse> {
  const res = await fetch(`/api/projects/readme?repo=${encodeURIComponent(repoUrl)}`, {
    credentials: "include",
  });
  const text = await res.text();
  if (!res.ok) {
    throwFromApiResponse(res.status, text);
  }
  return JSON.parse(text) as ProjectReadmeResponse;
}

/**
 * +1 on a project, with the skills the voter vouches for. Repeating it with
 * the same skills changes nothing.
 */
export async function voteForProject(
  id: string,
  skillIds?: string[],
): Promise<ProjectVoteResponse> {
  const res = await fetch(`${projectPath(id)}/vote`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify(skillIds ? { skillIds } : {}),
  });
  const text = await res.text();
  if (!res.ok) {
    throwFromApiResponse(res.status, text);
  }
  return JSON.parse(text) as ProjectVoteResponse;
}

export async function withdrawProjectVote(id: string): Promise<void> {
  const res = await fetch(`${projectPath(id)}/vote`, {
    method: "DELETE",
    credentials: "include",
  });
  if (!res.ok) {
    throwFromApiResponse(res.status, await res.text());
  }
}

/** Owner: invites a member to contribute (projects.md, slice 9). */
export function inviteContributor(id: string, userId: string): Promise<ProjectTeamResponse> {
  return sendJson(`${projectPath(id)}/contributors`, "POST", { userId });
}

/** The member accepts, declines or leaves. */
export function updateMyContribution(
  id: string,
  status: UpdateMyContributionBody["status"],
): Promise<ProjectResponse> {
  return sendJson(`${projectPath(id)}/contributors/me`, "PATCH", { status });
}

/** Owner or admin: cancels an invitation, or removes a co-contributor. */
export async function removeContributor(id: string, userId: string): Promise<void> {
  const res = await fetch(`${projectPath(id)}/contributors/${encodeURIComponent(userId)}`, {
    method: "DELETE",
    credentials: "include",
  });
  if (!res.ok) {
    throwFromApiResponse(res.status, await res.text());
  }
}

export async function deleteProject(id: string): Promise<void> {
  const res = await fetch(projectPath(id), { method: "DELETE", credentials: "include" });
  if (!res.ok) {
    throwFromApiResponse(res.status, await res.text());
  }
}
