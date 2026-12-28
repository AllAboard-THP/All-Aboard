import { relayAuthenticatedFetch } from "@/lib/bff-relay";
import { CACHE_TAGS } from "@/lib/cache-tags";

type RouteContext = { params: Promise<{ id: string }> };

/** The member accepts, declines or leaves (projects.md, slice 9). */
export async function PATCH(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const body = await request.text();
  return relayAuthenticatedFetch(
    `/projects/${encodeURIComponent(id)}/contributors/me`,
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: body.trim().length > 0 ? body : "{}",
    },
    // The help requests of a member who leaves are taken off the project, and
    // their seat shows the open spots again.
    [CACHE_TAGS.helpRequests, CACHE_TAGS.projects],
  );
}
