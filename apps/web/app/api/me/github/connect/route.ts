import { getApiBaseUrl } from "@/lib/api-server";
import { getAccessToken } from "@/lib/bff-relay";
import { githubReturnPath, withGithubResult } from "@/lib/github-link";

const redirectTo = (location: string) =>
  new Response(null, { status: 302, headers: { location, "cache-control": "no-store" } });

/** A page, not a call: whatever happens, the person lands somewhere readable. */
export async function GET(request: Request) {
  const returnTo = githubReturnPath(new URL(request.url).searchParams.get("returnTo"));
  const token = await getAccessToken();
  if (!token) return redirectTo(`/login?returnTo=${encodeURIComponent(returnTo)}`);
  const res = await fetch(
    `${getApiBaseUrl()}/me/github/connect?returnTo=${encodeURIComponent(returnTo)}`,
    { headers: { authorization: `Bearer ${token}` }, redirect: "manual", cache: "no-store" },
  );
  const location = res.status === 302 ? res.headers.get("location") : null;
  return redirectTo(location ?? withGithubResult(returnTo, "failed"));
}
