import type {
  CastResourceVoteBody,
  ResourceVotesResponse,
} from "@allaboard/types";

import { throwFromApiResponse } from "@/lib/map-api-error";

function votePath(resourceId: string): string {
  return `/api/resources/${encodeURIComponent(resourceId)}/vote`;
}

export async function castResourceVote(
  resourceId: string,
  body: CastResourceVoteBody,
): Promise<ResourceVotesResponse> {
  const res = await fetch(votePath(resourceId), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throwFromApiResponse(res.status, text);
  }
  return JSON.parse(text) as ResourceVotesResponse;
}

export async function withdrawResourceVote(resourceId: string): Promise<void> {
  const res = await fetch(votePath(resourceId), {
    method: "DELETE",
    credentials: "include",
  });
  if (!res.ok) {
    throwFromApiResponse(res.status, await res.text());
  }
}
