import { getApiBaseUrl } from "@/lib/api-server";
import {
  getAccessToken,
  missingTokenResponse,
  relayJsonResponse,
} from "@/lib/bff-relay";

export async function POST(request: Request) {
  const token = await getAccessToken();
  if (!token) {
    return missingTokenResponse();
  }
  const body = await request.text();
  const res = await fetch(`${getApiBaseUrl()}/legal/accept`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { body } : {}),
  });
  return relayJsonResponse(res);
}
