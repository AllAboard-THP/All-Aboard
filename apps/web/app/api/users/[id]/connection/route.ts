import { relayAuthenticatedFetch } from "@/lib/bff-relay";

type RouteContext = { params: Promise<{ id: string }> };

/** connections.md, slice 4: next to an answer, on a page that is the same for everyone. */
export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  return relayAuthenticatedFetch(`/users/${encodeURIComponent(id)}/connection`, {
    cache: "no-store",
  });
}

/** connections.md, slice 3: ask (`POST`), answer (`PATCH`), take back or remove (`DELETE`). */
async function relay(request: Request, context: RouteContext, method: "POST" | "PATCH") {
  const { id } = await context.params;
  return relayAuthenticatedFetch(`/users/${encodeURIComponent(id)}/connection`, {
    method,
    headers: { "content-type": "application/json" },
    body: await request.text(),
  });
}

export function POST(request: Request, context: RouteContext) {
  return relay(request, context, "POST");
}

export function PATCH(request: Request, context: RouteContext) {
  return relay(request, context, "PATCH");
}

export async function DELETE(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  return relayAuthenticatedFetch(`/users/${encodeURIComponent(id)}/connection`, {
    method: "DELETE",
  });
}
