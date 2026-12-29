import { relayAuthenticatedFetch } from "@/lib/bff-relay";

type RouteContext = { params: Promise<{ id: string }> };

const hiddenPath = async (context: RouteContext) =>
  `/admin/missions/${encodeURIComponent((await context.params).id)}/hidden`;

/** Hide a mission (admin). */
export async function PUT(_request: Request, context: RouteContext) {
  return relayAuthenticatedFetch(await hiddenPath(context), { method: "PUT" });
}

/** Show it again (admin). */
export async function DELETE(_request: Request, context: RouteContext) {
  return relayAuthenticatedFetch(await hiddenPath(context), { method: "DELETE" });
}
