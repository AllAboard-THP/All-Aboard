import { relayAuthenticatedFetch } from "@/lib/bff-relay";
import { CACHE_TAGS } from "@/lib/cache-tags";

type RouteContext = { params: Promise<{ id: string }> };

function projectPath(id: string): string {
  return `/projects/${encodeURIComponent(id)}`;
}

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  return relayAuthenticatedFetch(projectPath(id), { method: "GET" });
}

export async function PATCH(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const body = await request.text();
  // Help requests show the title of their project.
  return relayAuthenticatedFetch(
    projectPath(id),
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: body.trim().length > 0 ? body : "{}",
    },
    [CACHE_TAGS.helpRequests, CACHE_TAGS.projects],
  );
}

export async function DELETE(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  return relayAuthenticatedFetch(projectPath(id), { method: "DELETE" }, [
    CACHE_TAGS.helpRequests,
    CACHE_TAGS.projects,
  ]);
}
