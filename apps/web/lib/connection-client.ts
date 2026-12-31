/**
 * Connections in the browser, through the BFF.
 * Spec: Docs/product/connections.md (slice 3).
 */
import type {
  CreateChatReportResponse,
  CreateConnectionBody,
  CreateConnectionReportBody,
  UpdateConnectionBody,
  UserConnectionResponse,
} from "@allaboard/types";

import { throwFromApiResponse } from "@/lib/map-api-error";

/** Same limits as the API. */
export const CONNECTION_NOTE_MIN = 20;
export const CONNECTION_NOTE_MAX = 200;

/** Where the viewer and a member stand, in the browser's cache: `[key, member id]`. */
export const CONNECTION_QUERY_KEY = "connection";

async function send<T>(
  url: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  body?: object,
): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: "include",
    cache: "no-store",
    ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  if (!res.ok) throwFromApiResponse(res.status, text);
  return (text ? JSON.parse(text) : null) as T;
}

const connectionUrl = (memberId: string) => `/api/users/${encodeURIComponent(memberId)}/connection`;

export function fetchConnection(memberId: string): Promise<UserConnectionResponse> {
  return send(connectionUrl(memberId), "GET");
}

/** `connected` when the member had asked too. */
export function requestConnection(memberId: string, note: string): Promise<UserConnectionResponse> {
  return send(connectionUrl(memberId), "POST", (note ? { note } : {}) satisfies CreateConnectionBody);
}

export function answerConnection(
  memberId: string,
  status: UpdateConnectionBody["status"],
): Promise<UserConnectionResponse> {
  return send(connectionUrl(memberId), "PATCH", { status } satisfies UpdateConnectionBody);
}

/** Takes a request back, or removes the member from the crew. */
export function endConnection(memberId: string): Promise<null> {
  return send(connectionUrl(memberId), "DELETE");
}

export function reportConnectionRequest(
  memberId: string,
  body: CreateConnectionReportBody,
): Promise<CreateChatReportResponse> {
  return send(`${connectionUrl(memberId)}/reports`, "POST", body);
}

export function markConnectionAnswersSeen(): Promise<null> {
  return send("/api/me/connections/seen", "POST");
}
