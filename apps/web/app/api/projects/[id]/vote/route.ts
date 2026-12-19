import { relayAuthenticatedFetch } from "@/lib/bff-relay";

type RouteContext = { params: Promise<{ id: string }> };

function votePath(id: string): string {
  return `/projects/${encodeURIComponent(id)}/vote`;
}

export async function PUT(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  return relayAuthenticatedFetch(votePath(id), { method: "PUT" });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  return relayAuthenticatedFetch(votePath(id), { method: "DELETE" });
}
