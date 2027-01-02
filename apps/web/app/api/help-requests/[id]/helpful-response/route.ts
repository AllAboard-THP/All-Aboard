import { relayAuthenticatedFetch } from "@/lib/bff-relay";
import { CACHE_TAGS } from "@/lib/cache-tags";

type RouteContext = { params: Promise<{ id: string }> };

const path = (id: string) => `/help-requests/${encodeURIComponent(id)}/helpful-response`;

export async function PUT(request: Request, context: RouteContext) {
  const { id } = await context.params;
  return relayAuthenticatedFetch(
    path(id),
    {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: await request.text(),
    },
    [CACHE_TAGS.helpRequests],
  );
}

export async function DELETE(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  return relayAuthenticatedFetch(path(id), { method: "DELETE" }, [CACHE_TAGS.helpRequests]);
}
