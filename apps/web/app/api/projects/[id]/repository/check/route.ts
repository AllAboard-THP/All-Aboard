import { relayAuthenticatedFetch } from "@/lib/bff-relay";

type RouteContext = { params: Promise<{ id: string }> };

/** "Check again", for the owner (projects.md, slice 14). */
export async function POST(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  return relayAuthenticatedFetch(`/projects/${encodeURIComponent(id)}/repository/check`, {
    method: "POST",
  });
}
