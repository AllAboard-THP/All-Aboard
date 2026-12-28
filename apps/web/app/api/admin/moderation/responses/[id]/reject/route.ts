import { relayAuthenticatedFetch } from "@/lib/bff-relay";
import { CACHE_TAGS } from "@/lib/cache-tags";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  return relayAuthenticatedFetch(
    `/admin/moderation/responses/${encodeURIComponent(id)}/reject`,
    { method: "POST" },
    [CACHE_TAGS.helpRequests],
  );
}
