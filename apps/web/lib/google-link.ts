/** Connecting Google from the profile (ADR 0007). */
import type { GoogleAccountResponse, GoogleLinkResult } from "@allaboard/types";

import { throwFromApiResponse } from "@/lib/map-api-error";

export const GOOGLE_ACCOUNT_QUERY_KEY = ["google-account"] as const;
export const GOOGLE_CONNECT_HREF = "/api/me/google/connect";

const RESULTS: GoogleLinkResult[] = ["linked", "denied", "already_linked", "failed"];

/** `?google=` of the profile, back from Google. */
export function googleResultOf(value: string | null | undefined): GoogleLinkResult | null {
  return RESULTS.find((one) => one === value) ?? null;
}

export async function fetchGoogleAccount(): Promise<GoogleAccountResponse> {
  const res = await fetch("/api/me/google", { credentials: "include", cache: "no-store" });
  const text = await res.text();
  if (!res.ok) throwFromApiResponse(res.status, text);
  return JSON.parse(text) as GoogleAccountResponse;
}
