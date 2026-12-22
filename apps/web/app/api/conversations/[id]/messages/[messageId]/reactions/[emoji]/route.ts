import { relayAuthenticatedFetch } from "@/lib/bff-relay";

type RouteContext = {
  params: Promise<{ id: string; messageId: string; emoji: string }>;
};

/** Next decodes `emoji`; re-encode it for the API path (`❤️` keeps U+FE0F). */
async function reactionPath(context: RouteContext): Promise<string> {
  const { id, messageId, emoji } = await context.params;
  return `/conversations/${encodeURIComponent(id)}/messages/${encodeURIComponent(messageId)}/reactions/${encodeURIComponent(emoji)}`;
}

/** #241 lot 2 — add one of the six reactions. */
export async function PUT(_request: Request, context: RouteContext) {
  return relayAuthenticatedFetch(await reactionPath(context), { method: "PUT" });
}

export async function DELETE(_request: Request, context: RouteContext) {
  return relayAuthenticatedFetch(await reactionPath(context), { method: "DELETE" });
}
