import { relayAuthenticatedFetch } from "@/lib/bff-relay";

type RouteContext = { params: Promise<{ id: string; userId: string }> };

/** Owner or admin: cancels an invitation, or removes a co-contributor. */
export async function DELETE(_request: Request, context: RouteContext) {
  const { id, userId } = await context.params;
  return relayAuthenticatedFetch(
    `/projects/${encodeURIComponent(id)}/contributors/${encodeURIComponent(userId)}`,
    { method: "DELETE" },
  );
}
