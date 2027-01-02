import { relayAuthenticatedFetch } from "@/lib/bff-relay";

type RouteContext = { params: Promise<{ id: string }> };

/** connections.md, slice 3: report the connection request of a member. */
export async function POST(request: Request, context: RouteContext) {
  const { id } = await context.params;
  return relayAuthenticatedFetch(`/users/${encodeURIComponent(id)}/connection/reports`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: await request.text(),
  });
}
