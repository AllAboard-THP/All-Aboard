import { missingTokenResponse, getAccessToken, relayAuthenticatedFetch } from "@/lib/bff-relay";
import { COVER_MAX_BYTES } from "@/lib/project-cover";

type RouteContext = { params: Promise<{ id: string }> };

const coverPath = (id: string) => `/projects/${encodeURIComponent(id)}/cover`;

const tooLarge = () => Response.json({ error: "image_too_large" }, { status: 413 });

/** Owner: the body is the picture (projects.md, slice 13). */
export async function PUT(request: Request, context: RouteContext) {
  if (!(await getAccessToken())) return missingTokenResponse();
  if (Number(request.headers.get("content-length")) > COVER_MAX_BYTES) return tooLarge();
  const body = await request.arrayBuffer();
  if (body.byteLength > COVER_MAX_BYTES) return tooLarge();
  const { id } = await context.params;
  return relayAuthenticatedFetch(coverPath(id), {
    method: "PUT",
    headers: { "content-type": request.headers.get("content-type") ?? "application/octet-stream" },
    body,
  });
}

/** Owner or admin. */
export async function DELETE(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  return relayAuthenticatedFetch(coverPath(id), { method: "DELETE" });
}
