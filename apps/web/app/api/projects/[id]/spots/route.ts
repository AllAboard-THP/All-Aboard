import { relayAuthenticatedFetch } from "@/lib/bff-relay";

type RouteContext = { params: Promise<{ id: string }> };

/** Owner: opens a spot (projects.md, slice 16). */
export async function POST(request: Request, context: RouteContext) {
  const { id } = await context.params;
  return relayAuthenticatedFetch(`/projects/${encodeURIComponent(id)}/spots`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: (await request.text()) || "{}",
  });
}
