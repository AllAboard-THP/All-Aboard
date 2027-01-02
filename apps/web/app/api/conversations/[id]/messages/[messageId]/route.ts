import { relayAuthenticatedFetch } from "@/lib/bff-relay";

type RouteContext = { params: Promise<{ id: string; messageId: string }> };

/** #241 lot 2 — the author edits a text message. */
export async function PATCH(request: Request, context: RouteContext) {
  const { id, messageId } = await context.params;
  const body = await request.text();
  return relayAuthenticatedFetch(
    `/conversations/${encodeURIComponent(id)}/messages/${encodeURIComponent(messageId)}`,
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: body.trim().length > 0 ? body : "{}",
    },
  );
}

/** #241 — the author deletes a message ("Message deleted" for both). */
export async function DELETE(_request: Request, context: RouteContext) {
  const { id, messageId } = await context.params;
  return relayAuthenticatedFetch(
    `/conversations/${encodeURIComponent(id)}/messages/${encodeURIComponent(messageId)}`,
    { method: "DELETE" },
  );
}
