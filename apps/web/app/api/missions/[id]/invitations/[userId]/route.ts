import { relayAuthenticatedFetch } from "@/lib/bff-relay";

type RouteContext = { params: Promise<{ id: string; userId: string }> };

/** The author takes an invitation back. */
export async function DELETE(_request: Request, context: RouteContext) {
  const { id, userId } = await context.params;
  return relayAuthenticatedFetch(
    `/missions/${encodeURIComponent(id)}/invitations/${encodeURIComponent(userId)}`,
    { method: "DELETE" },
  );
}
