import { relayAuthenticatedFetch } from "@/lib/bff-relay";

type RouteContext = { params: Promise<{ id: string }> };

/** connections.md, slice 1: accept a message request, or set it aside. */
export async function PATCH(request: Request, context: RouteContext) {
  const { id } = await context.params;
  return relayAuthenticatedFetch(`/conversations/${encodeURIComponent(id)}/request`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: await request.text(),
  });
}
