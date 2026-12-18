import { relayAuthenticatedFetch } from "@/lib/bff-relay";

type RouteContext = { params: Promise<{ id: string }> };

async function blockPath(context: RouteContext): Promise<string> {
  const { id } = await context.params;
  return `/users/${encodeURIComponent(id)}/block`;
}

/** #241 — block a user: nobody can write in your conversation while it holds. */
export async function POST(_request: Request, context: RouteContext) {
  return relayAuthenticatedFetch(await blockPath(context), { method: "POST" });
}

export async function DELETE(_request: Request, context: RouteContext) {
  return relayAuthenticatedFetch(await blockPath(context), { method: "DELETE" });
}
