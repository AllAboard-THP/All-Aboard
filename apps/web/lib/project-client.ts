/**
 * Browser calls to the projects BFF (`/api/projects/*`, Docs/product/projects.md).
 * Errors throw {@link ApiRequestError} so forms can map them to `errors.*`.
 */
import type {
  CreateProjectBody,
  CreateProjectReportBody,
  CreateProjectReportResponse,
  ProjectReadmeResponse,
  ProjectResponse,
  ProjectTeamResponse,
  ProjectVoteBody,
  ProjectVoteResponse,
  UpdateAdminProjectReportBody,
  UpdateAdminProjectReportResponse,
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
 * the same skills changes nothing. `includeTeam` adds who joined since.
 */
export async function voteForProject(
  id: string,
  body: ProjectVoteBody,
): Promise<ProjectVoteResponse> {
  const res = await fetch(`${projectPath(id)}/vote`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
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

/** The member accepts, declines or leaves, or says which skills they worked with. */
export function updateMyContribution(
  id: string,
  body: UpdateMyContributionBody,
): Promise<ProjectResponse> {
  return sendJson(`${projectPath(id)}/contributors/me`, "PATCH", body);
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

/** A member of the team: asks GitHub about the repository now (projects.md, slice 14). */
export function checkProjectRepository(id: string): Promise<ProjectResponse> {
  return sendJson(`${projectPath(id)}/repository/check`, "POST", {});
}

/** Owner: sends a new cover (projects.md, slice 13). */
export async function uploadProjectCover(id: string, file: File): Promise<ProjectResponse> {
  const res = await fetch(`${projectPath(id)}/cover`, {
    method: "PUT",
    headers: { "content-type": file.type },
    credentials: "include",
    body: file,
  });
  const text = await res.text();
  if (!res.ok) {
    throwFromApiResponse(res.status, text);
  }
  return JSON.parse(text) as ProjectResponse;
}

/** Owner or admin. */
export async function removeProjectCover(id: string): Promise<void> {
  const res = await fetch(`${projectPath(id)}/cover`, {
    method: "DELETE",
    credentials: "include",
  });
  if (!res.ok) {
    throwFromApiResponse(res.status, await res.text());
  }
}

/** A member who is not on the team reports the project (projects.md, slice 12). */
export function reportProject(
  id: string,
  body: CreateProjectReportBody,
): Promise<CreateProjectReportResponse> {
  return sendJson(`${projectPath(id)}/reports`, "POST", body);
}

/** Admin: resolves, dismisses or reopens a report, or deletes the project. */
export function updateAdminProjectReport(
  reportId: string,
  body: UpdateAdminProjectReportBody,
): Promise<UpdateAdminProjectReportResponse> {
  return sendJson(`/api/admin/project-reports/${encodeURIComponent(reportId)}`, "PATCH", body);
}

export async function deleteProject(id: string): Promise<void> {
  const res = await fetch(projectPath(id), { method: "DELETE", credentials: "include" });
  if (!res.ok) {
    throwFromApiResponse(res.status, await res.text());
  }
}
