import { relayAuthenticatedFetch } from "@/lib/bff-relay";

type RouteContext = { params: Promise<{ id: string; messageId: string }> };

/** #241 — the author deletes a message ("Message deleted" for both). */
export async function DELETE(_request: Request, context: RouteContext) {
  const { id, messageId } = await context.params;
  return relayAuthenticatedFetch(
    `/conversations/${encodeURIComponent(id)}/messages/${encodeURIComponent(messageId)}`,
    { method: "DELETE" },
  );
}
