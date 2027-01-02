import { relayAuthenticatedFetch, upstreamQuerySuffix } from "@/lib/bff-relay";

/** README preview from GitHub (`GET /projects/readme?repo=`). */
export async function GET(request: Request) {
  return relayAuthenticatedFetch(`/projects/readme${upstreamQuerySuffix(request)}`, {
    method: "GET",
  });
}
