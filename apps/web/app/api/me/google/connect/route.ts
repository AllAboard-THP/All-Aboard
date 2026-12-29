import { getApiBaseUrl } from "@/lib/api-server";
import { getAccessToken } from "@/lib/bff-relay";

const redirectTo = (location: string) =>
  new Response(null, { status: 302, headers: { location, "cache-control": "no-store" } });

/** A page, not a call: whatever happens, the person lands somewhere readable. */
export async function GET() {
  const token = await getAccessToken();
  if (!token) return redirectTo("/login?returnTo=%2Fprofile");
  const res = await fetch(`${getApiBaseUrl()}/me/google/connect`, {
    headers: { authorization: `Bearer ${token}` },
    redirect: "manual",
    cache: "no-store",
  });
  const location = res.status === 302 ? res.headers.get("location") : null;
  return redirectTo(location ?? "/profile?google=failed");
}
