import { relayAuthenticatedFetch } from "@/lib/bff-relay";

type RouteContext = { params: Promise<{ skillId: string }> };

const alertPath = async (context: RouteContext) =>
  `/me/mission-alerts/${encodeURIComponent((await context.params).skillId)}`;

/** Alert the member about new missions with this skill. */
export async function PUT(_request: Request, context: RouteContext) {
  return relayAuthenticatedFetch(await alertPath(context), { method: "PUT" });
}

/** Stop. */
export async function DELETE(_request: Request, context: RouteContext) {
  return relayAuthenticatedFetch(await alertPath(context), { method: "DELETE" });
}
