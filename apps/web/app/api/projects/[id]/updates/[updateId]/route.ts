import { relayAuthenticatedFetch } from "@/lib/bff-relay";
import { CACHE_TAGS } from "@/lib/cache-tags";

type RouteContext = { params: Promise<{ id: string; updateId: string }> };

async function pathOf(context: RouteContext): Promise<string> {
  const { id, updateId } = await context.params;
  return `/projects/${encodeURIComponent(id)}/updates/${encodeURIComponent(updateId)}`;
}

/** Its author corrects an update. */
export async function PATCH(request: Request, context: RouteContext) {
  return relayAuthenticatedFetch(
    await pathOf(context),
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: (await request.text()) || "{}",
    },
    [CACHE_TAGS.projects],
  );
}

/** Its author, the owner or an admin. */
export async function DELETE(_request: Request, context: RouteContext) {
  return relayAuthenticatedFetch(await pathOf(context), { method: "DELETE" }, [
    CACHE_TAGS.projects,
  ]);
}
