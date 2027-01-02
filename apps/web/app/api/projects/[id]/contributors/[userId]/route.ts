import { relayAuthenticatedFetch } from "@/lib/bff-relay";
import { CACHE_TAGS } from "@/lib/cache-tags";

type RouteContext = { params: Promise<{ id: string; userId: string }> };

/** Owner: the member who joined through a spot has contributed (projects.md, slice 16). */
export async function PATCH(request: Request, context: RouteContext) {
  const { id, userId } = await context.params;
  return relayAuthenticatedFetch(
    `/projects/${encodeURIComponent(id)}/contributors/${encodeURIComponent(userId)}`,
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: (await request.text()) || "{}",
    },
  );
}

/** Owner or admin: cancels an invitation, or removes a co-contributor. */
export async function DELETE(_request: Request, context: RouteContext) {
  const { id, userId } = await context.params;
  return relayAuthenticatedFetch(
    `/projects/${encodeURIComponent(id)}/contributors/${encodeURIComponent(userId)}`,
    { method: "DELETE" },
    // The help requests of a removed member leave the project, and their seat is free.
    [CACHE_TAGS.helpRequests, CACHE_TAGS.projects],
  );
}
