import { relayAuthenticatedFetch } from "@/lib/bff-relay";
import { CACHE_TAGS } from "@/lib/cache-tags";

type RouteContext = { params: Promise<{ id: string }> };

/** Owner: opens a spot (projects.md, slice 16). */
export async function POST(request: Request, context: RouteContext) {
  const { id } = await context.params;
  return relayAuthenticatedFetch(
    `/projects/${encodeURIComponent(id)}/spots`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: (await request.text()) || "{}",
    },
    [CACHE_TAGS.projects],
  );
}
