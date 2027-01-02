import { relayAuthenticatedFetch, upstreamQuerySuffix } from "@/lib/bff-relay";

/** #241 lot 3 — search my conversations (`q`, `page`). */
export async function GET(request: Request) {
  return relayAuthenticatedFetch(`/conversations/search${upstreamQuerySuffix(request)}`, {
    method: "GET",
    cache: "no-store",
  });
}
