import type { GoogleLinkResult, OAuthAuthError } from "@allaboard/types";

export function buildPostOAuthRedirectUrl(
  webAppUrl: string,
  cguAcceptedAt: Date | null | undefined,
): string {
  const base = webAppUrl.replace(/\/$/, "");
  const path = cguAcceptedAt ? "/feed" : "/onboarding";
  return `${base}${path}`;
}

/**
 * The address is on an account that Google may not open: sign in with the passkey,
 * then connect Google from the profile.
 */
export function buildGoogleAccountExistsRedirectUrl(webAppUrl: string): string {
  const base = webAppUrl.replace(/\/$/, "");
  const query = new URLSearchParams({
    auth_error: "google_account_exists" satisfies OAuthAuthError,
    returnTo: "/profile",
  });
  return `${base}/login?${query}`;
}

/** Back to the profile, after connecting Google from there. */
export function buildGoogleLinkRedirectUrl(
  webAppUrl: string,
  result: GoogleLinkResult,
): string {
  return `${webAppUrl.replace(/\/$/, "")}/profile?google=${result}`;
}

export function buildOAuthErrorRedirectUrl(webAppUrl: string): string {
  const base = webAppUrl.replace(/\/$/, "");
  return `${base}/?auth_error=oauth_failed`;
}
