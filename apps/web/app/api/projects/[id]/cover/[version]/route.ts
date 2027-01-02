import { getApiBaseUrl } from "@/lib/api-server";
import { getAccessToken, upstreamQuerySuffix } from "@/lib/bff-relay";

type RouteContext = { params: Promise<{ id: string; version: string }> };

const RELAYED_HEADERS = ["content-type", "cache-control", "x-content-type-options"];

/**
 * Covers come from the address of the site: no public API address to set on
 * each environment. The session only matters to admins, who also read a cover
 * kept for a report.
 */
export async function GET(request: Request, context: RouteContext) {
  const { id, version } = await context.params;
  const token = await getAccessToken();
  const res = await fetch(
    `${getApiBaseUrl()}/projects/${encodeURIComponent(id)}/cover/${encodeURIComponent(version)}${upstreamQuerySuffix(request)}`,
    { cache: "no-store", headers: token ? { authorization: `Bearer ${token}` } : {} },
  );
  const headers = new Headers();
  for (const name of RELAYED_HEADERS) {
    const value = res.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(res.body, { status: res.status, headers });
}
