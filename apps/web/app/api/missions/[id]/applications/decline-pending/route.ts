import { relayAuthenticatedFetch } from "@/lib/bff-relay";

type RouteContext = { params: Promise<{ id: string }> };

/** Tell everyone who still waits that they were not selected (author). */
export async function POST(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  return relayAuthenticatedFetch(
    `/missions/${encodeURIComponent(id)}/applications/decline-pending`,
    { method: "POST" },
  );
}
