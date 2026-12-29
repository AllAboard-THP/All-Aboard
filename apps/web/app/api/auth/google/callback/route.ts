import { getApiBaseUrl } from "@/lib/api-server";
import { getAccessToken, relayRedirectWithCookies } from "@/lib/bff-relay";

/**
 * Google sends the person back here, after a sign-in or after connecting Google
 * from the profile. For the second, the API checks that the same session left.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const upstream = new URL(`${getApiBaseUrl()}/auth/google/callback`);
  upstream.search = url.search;

  const token = await getAccessToken();
  const res = await fetch(upstream.toString(), {
    headers: token ? { authorization: `Bearer ${token}` } : {},
    redirect: "manual",
  });
  return relayRedirectWithCookies(res);
}
