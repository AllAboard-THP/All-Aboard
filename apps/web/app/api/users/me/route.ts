import { getApiBaseUrl } from "@/lib/api-server";
import {
  getAccessToken,
  missingTokenResponse,
  relayJsonResponse,
  revalidateAfterChange,
} from "@/lib/bff-relay";
import { CACHE_TAGS } from "@/lib/cache-tags";

export async function PATCH(request: Request) {
  const token = await getAccessToken();
  if (!token) {
    return missingTokenResponse();
  }
  const body = await request.text();
  const res = await fetch(`${getApiBaseUrl()}/users/me`, {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    },
    body,
  });
  // The name of the member shows on what they wrote.
  revalidateAfterChange(res, [CACHE_TAGS.helpRequests, CACHE_TAGS.resources]);
  return relayJsonResponse(res);
}
