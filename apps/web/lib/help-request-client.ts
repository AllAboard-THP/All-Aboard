import type {
  SuggestTagsBody,
  SuggestTagsResponse,
  UpdateHelpRequestBody,
  UpdateHelpRequestResponse,
  UpdateResponseBody,
  UpdateResponseResponse,
} from "@allaboard/types";

import { throwFromApiResponse } from "@/lib/map-api-error";

export async function updateHelpRequest(
  id: string,
  body: UpdateHelpRequestBody,
): Promise<UpdateHelpRequestResponse> {
  const res = await fetch(`/api/help-requests/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throwFromApiResponse(res.status, text);
  }
  return JSON.parse(text) as UpdateHelpRequestResponse;
}

export async function suggestHelpRequestTags(
  body: SuggestTagsBody,
): Promise<SuggestTagsResponse> {
  const res = await fetch("/api/help-requests/suggest-tags", {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throwFromApiResponse(res.status, text);
  }
  return JSON.parse(text) as SuggestTagsResponse;
}

export async function requestMentorHelp(
  id: string,
): Promise<UpdateHelpRequestResponse> {
  const res = await fetch(
    `/api/help-requests/${encodeURIComponent(id)}/help-mentor`,
    {
      method: "POST",
      credentials: "include",
    },
  );
  const text = await res.text();
  if (!res.ok) {
    throwFromApiResponse(res.status, text);
  }
  return JSON.parse(text) as UpdateHelpRequestResponse;
}

function helpfulResponsePath(helpRequestId: string): string {
  return `/api/help-requests/${encodeURIComponent(helpRequestId)}/helpful-response`;
}

/** "This reply helped me": one reply per request, which becomes resolved. */
export async function setHelpfulResponse(
  helpRequestId: string,
  responseId: string,
): Promise<void> {
  const res = await fetch(helpfulResponsePath(helpRequestId), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ responseId }),
  });
  if (!res.ok) {
    throwFromApiResponse(res.status, await res.text());
  }
}

/** Takes the mark off. The request stays resolved. */
export async function clearHelpfulResponse(helpRequestId: string): Promise<void> {
  const res = await fetch(helpfulResponsePath(helpRequestId), {
    method: "DELETE",
    credentials: "include",
  });
  if (!res.ok) {
    throwFromApiResponse(res.status, await res.text());
  }
}

export async function deleteHelpRequest(id: string): Promise<void> {
  const res = await fetch(`/api/help-requests/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "include",
  });
  if (res.status === 204 || res.ok) {
    return;
  }
  throwFromApiResponse(res.status, await res.text());
}

export async function updateResponse(
  helpRequestId: string,
  responseId: string,
  body: UpdateResponseBody,
): Promise<UpdateResponseResponse> {
  const res = await fetch(
    `/api/help-requests/${encodeURIComponent(helpRequestId)}/responses/${encodeURIComponent(responseId)}`,
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify(body),
    },
  );
  const text = await res.text();
  if (!res.ok) {
    throwFromApiResponse(res.status, text);
  }
  return JSON.parse(text) as UpdateResponseResponse;
}

export async function deleteResponse(
  helpRequestId: string,
  responseId: string,
): Promise<void> {
  const res = await fetch(
    `/api/help-requests/${encodeURIComponent(helpRequestId)}/responses/${encodeURIComponent(responseId)}`,
    { method: "DELETE", credentials: "include" },
  );
  if (res.status === 204 || res.ok) {
    return;
  }
  throwFromApiResponse(res.status, await res.text());
}
