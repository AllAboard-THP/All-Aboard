import { relayAuthenticatedFetch } from "@/lib/bff-relay";
import { CACHE_TAGS } from "@/lib/cache-tags";

type RouteContext = { params: Promise<{ id: string }> };

/** Resolve (optionally deleting the project), dismiss or reopen a project report (admin). */
export async function PATCH(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const body = await request.text();
  return relayAuthenticatedFetch(
    `/admin/project-reports/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: body.trim().length > 0 ? body : "{}",
    },
    [CACHE_TAGS.helpRequests, CACHE_TAGS.projects],
  );
}
