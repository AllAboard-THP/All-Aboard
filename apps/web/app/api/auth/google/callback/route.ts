import { cookies } from "next/headers";
import { getApiBaseUrl } from "@/lib/api-server";
import { getAccessToken, relayRedirectWithCookies } from "@/lib/bff-relay";

/** Set by the API when a sign-in leaves for Google (ADR 0007). */
const BROWSER_COOKIE = "google_oauth";

/**
 * Google sends the person back here, after a sign-in or after connecting Google
 * from the profile. The API checks that the same browser left, for the first,
 * or the same session, for the second: it needs both cookies.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const upstream = new URL(`${getApiBaseUrl()}/auth/google/callback`);
  upstream.search = url.search;

  const token = await getAccessToken();
  const browser = (await cookies()).get(BROWSER_COOKIE)?.value;
  const res = await fetch(upstream.toString(), {
    headers: {
      ...(token && { authorization: `Bearer ${token}` }),
      ...(browser && { cookie: `${BROWSER_COOKIE}=${encodeURIComponent(browser)}` }),
    },
    redirect: "manual",
  });
  return relayRedirectWithCookies(res);
}
