import { relayAuthenticatedFetch } from "@/lib/bff-relay";
import { CACHE_TAGS } from "@/lib/cache-tags";

type RouteContext = { params: Promise<{ id: string }> };

/** The team posts an update (projects.md, slice 19). */
export async function POST(request: Request, context: RouteContext) {
  const { id } = await context.params;
  return relayAuthenticatedFetch(
    `/projects/${encodeURIComponent(id)}/updates`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: (await request.text()) || "{}",
    },
    [CACHE_TAGS.projects],
  );
}
