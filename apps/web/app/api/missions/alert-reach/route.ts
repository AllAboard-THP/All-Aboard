import { relayAuthenticatedFetch, upstreamQuerySuffix } from "@/lib/bff-relay";

/** How many members a mission with these skills would reach. */
export async function GET(request: Request) {
  return relayAuthenticatedFetch(`/missions/alert-reach${upstreamQuerySuffix(request)}`, {
    method: "GET",
  });
}
