/**
 * Browser calls to the missions BFF (`/api/missions/*`, #193).
 * Errors throw {@link ApiRequestError} so forms can map them to `errors.*`.
 */
import type {
  CreateMissionApplicationBody,
  CreateMissionBody,
  DeclinePendingResponse,
  MissionAlertReachResponse,
  MissionApplicationDecisionBody,
  MissionApplicationResponse,
  MissionResponse,
  UpdateMissionApplicationBody,
  UpdateMissionBody,
  ValidateMissionApplicationBody,
} from "@allaboard/types";

import { throwFromApiResponse } from "@/lib/map-api-error";

function missionPath(id: string): string {
  return `/api/missions/${encodeURIComponent(id)}`;
}

function applicationPath(missionId: string, applicationId: string): string {
  return `${missionPath(missionId)}/applications/${encodeURIComponent(applicationId)}`;
}

async function sendJson<T>(
  url: string,
  method: "POST" | "PATCH",
  body: unknown,
): Promise<T> {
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

async function sendDelete(url: string): Promise<void> {
  const res = await fetch(url, { method: "DELETE", credentials: "include" });
  if (!res.ok) {
    throwFromApiResponse(res.status, await res.text());
  }
}

export function createMission(body: CreateMissionBody): Promise<MissionResponse> {
  return sendJson("/api/missions", "POST", body);
}

export function updateMission(
  id: string,
  body: UpdateMissionBody,
): Promise<MissionResponse> {
  return sendJson(missionPath(id), "PATCH", body);
}

export function deleteMission(id: string): Promise<void> {
  return sendDelete(missionPath(id));
}

/** The answers to the viewer's applications are on screen. */
export async function markMissionAnswersSeen(): Promise<void> {
  const res = await fetch("/api/me/mission-applications/seen", {
    method: "POST",
    credentials: "include",
  });
  if (!res.ok) {
    throwFromApiResponse(res.status, await res.text());
  }
}

/** Tell everyone who still waits that they were not selected. */
export function declinePendingApplications(missionId: string): Promise<DeclinePendingResponse> {
  return sendJson(`${missionPath(missionId)}/applications/decline-pending`, "POST", {});
}

async function sendInvitation(url: string, method: string, body?: unknown): Promise<void> {
  const res = await fetch(url, {
    method,
    credentials: "include",
    ...(body ?
      { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }
    : {}),
  });
  if (!res.ok) {
    throwFromApiResponse(res.status, await res.text());
  }
}

/** Invite someone who took part in another mission of the author (missions.md, slice 11). */
export function inviteToMission(missionId: string, userId: string): Promise<void> {
  return sendInvitation(`${missionPath(missionId)}/invitations`, "POST", { userId });
}

export function cancelMissionInvitation(missionId: string, userId: string): Promise<void> {
  return sendInvitation(
    `${missionPath(missionId)}/invitations/${encodeURIComponent(userId)}`,
    "DELETE",
  );
}

/** The invited person joins, or says no. */
export function answerMissionInvitation(
  missionId: string,
  status: "accepted" | "declined",
): Promise<void> {
  return sendInvitation(`${missionPath(missionId)}/invitations/mine`, "PATCH", { status });
}

/** Alert the member about new missions with this skill, or stop. */
export async function setMissionAlert(skillId: string, on: boolean): Promise<void> {
  const res = await fetch(`/api/me/mission-alerts/${encodeURIComponent(skillId)}`, {
    method: on ? "PUT" : "DELETE",
    credentials: "include",
  });
  if (!res.ok) {
    throwFromApiResponse(res.status, await res.text());
  }
}

/** The member opened the list of missions. */
export async function markMissionAlertsSeen(): Promise<void> {
  const res = await fetch("/api/me/mission-alerts/seen", {
    method: "POST",
    credentials: "include",
  });
  if (!res.ok) {
    throwFromApiResponse(res.status, await res.text());
  }
}

/** Mentor or admin: how many members a mission with these skills would reach. */
export async function fetchMissionAlertReach(
  skillIds: string[],
): Promise<MissionAlertReachResponse> {
  const query = skillIds.map(encodeURIComponent).join(",");
  const res = await fetch(`/api/missions/alert-reach?skillIds=${query}`, {
    credentials: "include",
  });
  const text = await res.text();
  if (!res.ok) {
    throwFromApiResponse(res.status, text);
  }
  return JSON.parse(text) as MissionAlertReachResponse;
}

/** Admin: hide a mission, or show it again. */
export async function setMissionHidden(id: string, hidden: boolean): Promise<void> {
  const res = await fetch(`/api/admin/missions/${encodeURIComponent(id)}/hidden`, {
    method: hidden ? "PUT" : "DELETE",
    credentials: "include",
  });
  if (!res.ok) {
    throwFromApiResponse(res.status, await res.text());
  }
}

export function applyToMission(
  missionId: string,
  body: CreateMissionApplicationBody,
): Promise<MissionApplicationResponse> {
  return sendJson(`${missionPath(missionId)}/applications`, "POST", body);
}

export function withdrawMyApplication(missionId: string): Promise<void> {
  return sendDelete(`${missionPath(missionId)}/applications/mine`);
}

export function decideApplication(
  missionId: string,
  applicationId: string,
  body: MissionApplicationDecisionBody,
): Promise<MissionApplicationResponse> {
  return sendJson(`${applicationPath(missionId, applicationId)}/decision`, "POST", body);
}

export function updateApplication(
  missionId: string,
  applicationId: string,
  body: UpdateMissionApplicationBody,
): Promise<MissionApplicationResponse> {
  return sendJson(applicationPath(missionId, applicationId), "PATCH", body);
}

export function validateApplication(
  missionId: string,
  applicationId: string,
  body: ValidateMissionApplicationBody,
): Promise<MissionApplicationResponse> {
  return sendJson(`${applicationPath(missionId, applicationId)}/validate`, "POST", body);
}

export function withdrawValidation(
  missionId: string,
  applicationId: string,
): Promise<void> {
  return sendDelete(`${applicationPath(missionId, applicationId)}/validation`);
}
