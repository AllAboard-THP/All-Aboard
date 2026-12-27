import { relayAuthenticatedFetch } from "@/lib/bff-relay";
import { CACHE_TAGS } from "@/lib/cache-tags";

type RouteContext = { params: Promise<{ id: string; spotId: string }> };

/** Owner: edits a spot, closes it or opens it again. */
export async function PATCH(request: Request, context: RouteContext) {
  const { id, spotId } = await context.params;
  return relayAuthenticatedFetch(
    `/projects/${encodeURIComponent(id)}/spots/${encodeURIComponent(spotId)}`,
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: (await request.text()) || "{}",
    },
    [CACHE_TAGS.projects],
  );
}
