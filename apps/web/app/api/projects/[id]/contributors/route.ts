import { relayAuthenticatedFetch } from "@/lib/bff-relay";
import { CACHE_TAGS } from "@/lib/cache-tags";

type RouteContext = { params: Promise<{ id: string }> };

/** Invites a co-contributor (projects.md, slice 9). */
export async function POST(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const body = await request.text();
  return relayAuthenticatedFetch(
    `/projects/${encodeURIComponent(id)}/contributors`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: body.trim().length > 0 ? body : "{}",
    },
    // An invitation holds a seat: the last one hides the open spots.
    [CACHE_TAGS.projects],
  );
}
