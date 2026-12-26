import { relayAuthenticatedFetch } from "@/lib/bff-relay";

type RouteContext = { params: Promise<{ id: string; spotId: string }> };

async function pathOf(context: RouteContext): Promise<string> {
  const { id, spotId } = await context.params;
  return `/projects/${encodeURIComponent(id)}/spots/${encodeURIComponent(spotId)}/application`;
}

/** A member applies to a spot. */
export async function PUT(request: Request, context: RouteContext) {
  return relayAuthenticatedFetch(await pathOf(context), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: (await request.text()) || "{}",
  });
}

/** The member withdraws. */
export async function DELETE(_request: Request, context: RouteContext) {
  return relayAuthenticatedFetch(await pathOf(context), { method: "DELETE" });
}
