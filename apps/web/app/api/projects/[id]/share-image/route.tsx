import { fetchProject } from "@/lib/api-server";
import { shareImageResponse } from "@/lib/share-image-response";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Share image of a project without a cover (projects.md, slice 13): its title
 * and summary. No member name and no count, so that it does not go stale.
 */
export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  const result = await fetchProject(id);
  if (!result.ok) {
    const missing = result.status === 404 || result.status === 400;
    return Response.json(
      { error: missing ? "project_not_found" : "service_unavailable" },
      { status: missing ? 404 : 502 },
    );
  }
  return shareImageResponse(result.data.item.title, result.data.item.summary);
}
