import { relayAuthenticatedFetch } from "@/lib/bff-relay";
import { CACHE_TAGS } from "@/lib/cache-tags";

type RouteContext = { params: Promise<{ id: string; responseId: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const { id, responseId } = await context.params;
  const body = await request.text();
  return relayAuthenticatedFetch(
    `/help-requests/${encodeURIComponent(id)}/responses/${encodeURIComponent(responseId)}`,
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body,
    },
    [CACHE_TAGS.helpRequests],
  );
}

export async function DELETE(_request: Request, context: RouteContext) {
  const { id, responseId } = await context.params;
  return relayAuthenticatedFetch(
    `/help-requests/${encodeURIComponent(id)}/responses/${encodeURIComponent(responseId)}`,
    { method: "DELETE" },
    [CACHE_TAGS.helpRequests],
  );
}
