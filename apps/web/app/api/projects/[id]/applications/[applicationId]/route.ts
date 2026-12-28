import { relayAuthenticatedFetch } from "@/lib/bff-relay";
import { CACHE_TAGS } from "@/lib/cache-tags";

type RouteContext = { params: Promise<{ id: string; applicationId: string }> };

/** Owner: accepts an application, or not. */
export async function PATCH(request: Request, context: RouteContext) {
  const { id, applicationId } = await context.params;
  return relayAuthenticatedFetch(
    `/projects/${encodeURIComponent(id)}/applications/${encodeURIComponent(applicationId)}`,
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: (await request.text()) || "{}",
    },
    // Accepting fills the spot.
    [CACHE_TAGS.projects],
  );
}
