import { getApiBaseUrl } from "@/lib/api-server";
import { getAccessToken } from "@/lib/bff-relay";
import { withGithubResult } from "@/lib/github-link";

/** GitHub sends the person back here. The API checks that the same session left. */
export async function GET(request: Request) {
  const token = await getAccessToken();
  const res = await fetch(`${getApiBaseUrl()}/me/github/callback${new URL(request.url).search}`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
    redirect: "manual",
    cache: "no-store",
  });
  const location = res.status === 302 ? res.headers.get("location") : null;
  return new Response(null, {
    status: 302,
    headers: {
      location: location ?? withGithubResult("/profile", "failed"),
      "cache-control": "no-store",
    },
  });
}
