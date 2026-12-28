/**
 * Browser calls to the projects BFF (`/api/projects/*`, Docs/product/projects.md).
 * Errors throw {@link ApiRequestError} so forms can map them to `errors.*`.
 */
import type {
  ConfirmContributorBody,
  CreateProjectBody,
  CreateProjectReportBody,
  CreateProjectReportResponse,
  CreateProjectSpotBody,
  ProjectReadmeResponse,
  ProjectResponse,
  ProjectSpotsResponse,
  ProjectTeamResponse,
  ProjectUpdateBody,
  ProjectVoteBody,
  ProjectVoteResponse,
  SuggestProjectBody,
  SuggestProjectResponse,
  UpdateAdminProjectReportBody,
  UpdateAdminProjectReportResponse,
  UpdateMyContributionBody,
  UpdateProjectBody,
  UpdateProjectSpotBody,
} from "@allaboard/types";

import { throwFromApiResponse } from "@/lib/map-api-error";

function projectPath(id: string): string {
  return `/api/projects/${encodeURIComponent(id)}`;
}

async function sendJson<T>(
  url: string,
  method: "POST" | "PUT" | "PATCH",
  body: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch(url, {
    method,
    signal,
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

/** AI help of the form: a summary and skills from the description. Nothing is saved. */
export function suggestProject(body: SuggestProjectBody): Promise<SuggestProjectResponse> {
  return sendJson("/api/projects/suggestions", "POST", body, AbortSignal.timeout(15_000));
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

/** Owner: the member who joined through a spot has contributed (projects.md, slice 16). */
export function confirmContributor(id: string, userId: string): Promise<ProjectTeamResponse> {
  const body: ConfirmContributorBody = { confirmed: true };
  return sendJson(`${projectPath(id)}/contributors/${encodeURIComponent(userId)}`, "PATCH", body);
}

/** Owner: opens a spot. */
export function createProjectSpot(
  id: string,
  body: CreateProjectSpotBody,
): Promise<ProjectSpotsResponse> {
  return sendJson(`${projectPath(id)}/spots`, "POST", body);
}

/** Owner: edits a spot, closes it, or opens it again for 30 days. */
export function updateProjectSpot(
  id: string,
  spotId: string,
  body: UpdateProjectSpotBody,
): Promise<ProjectSpotsResponse> {
  return sendJson(`${projectPath(id)}/spots/${encodeURIComponent(spotId)}`, "PATCH", body);
}

function applicationPath(id: string, spotId: string): string {
  return `${projectPath(id)}/spots/${encodeURIComponent(spotId)}/application`;
}

export function applyToProjectSpot(
  id: string,
  spotId: string,
  message: string,
): Promise<ProjectResponse> {
  return sendJson(applicationPath(id, spotId), "PUT", { message });
}

export async function withdrawProjectApplication(id: string, spotId: string): Promise<void> {
  const res = await fetch(applicationPath(id, spotId), { method: "DELETE", credentials: "include" });
  if (!res.ok) throwFromApiResponse(res.status, await res.text());
}

/** Owner: accepting adds the member to the team at once. */
export function answerProjectApplication(
  id: string,
  applicationId: string,
  status: "accepted" | "declined",
): Promise<ProjectSpotsResponse> {
  const path = `${projectPath(id)}/applications/${encodeURIComponent(applicationId)}`;
  return sendJson(path, "PATCH", { status });
}

export async function markProjectAnswersSeen(): Promise<void> {
  const res = await fetch("/api/me/project-applications/seen", {
    method: "POST",
    credentials: "include",
  });
  if (!res.ok) throwFromApiResponse(res.status, await res.text());
}

function updatePath(id: string, updateId: string): string {
  return `${projectPath(id)}/updates/${encodeURIComponent(updateId)}`;
}

/** The team says how the project is going (projects.md, slice 19). */
export function postProjectUpdate(id: string, text: string): Promise<ProjectResponse> {
  const body: ProjectUpdateBody = { body: text };
  return sendJson(`${projectPath(id)}/updates`, "POST", body);
}

export function editProjectUpdate(
  id: string,
  updateId: string,
  text: string,
): Promise<ProjectResponse> {
  const body: ProjectUpdateBody = { body: text };
  return sendJson(updatePath(id, updateId), "PATCH", body);
}

export async function deleteProjectUpdate(id: string, updateId: string): Promise<void> {
  const res = await fetch(updatePath(id, updateId), { method: "DELETE", credentials: "include" });
  if (!res.ok) throwFromApiResponse(res.status, await res.text());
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
