/** Connecting GitHub (projects.md, slice 14): the way there and back. */
import type { GithubAccountResponse, GithubLinkResult } from "@allaboard/types";

import { throwFromApiResponse } from "@/lib/map-api-error";

export const GITHUB_ACCOUNT_QUERY_KEY = ["github-account"] as const;

/** A page of the site, or the profile. The API checks it again. */
export function githubReturnPath(value: string | null | undefined): string {
  return value && value.length <= 300 && /^\/(?![/\\])[^\s\\]*$/.test(value) ? value : "/profile";
}

export function withGithubResult(path: string, result: GithubLinkResult): string {
  return `${path}${path.includes("?") ? "&" : "?"}github=${result}`;
}

const RESULTS: GithubLinkResult[] = ["linked", "denied", "already_linked", "failed"];

/** `?github=` of the page the person comes back to. */
export function githubResultOf(value: string | null | undefined): GithubLinkResult | null {
  return RESULTS.find((one) => one === value) ?? null;
}

export function githubConnectHref(returnTo: string): string {
  return `/api/me/github/connect?returnTo=${encodeURIComponent(returnTo)}`;
}

async function call(init: RequestInit): Promise<string> {
  const res = await fetch("/api/me/github", { credentials: "include", cache: "no-store", ...init });
  const text = await res.text();
  if (!res.ok) throwFromApiResponse(res.status, text);
  return text;
}

export async function fetchGithubAccount(): Promise<GithubAccountResponse> {
  return JSON.parse(await call({})) as GithubAccountResponse;
}

export async function showGithubOnProfile(showOnProfile: boolean): Promise<GithubAccountResponse> {
  return JSON.parse(
    await call({
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ showOnProfile }),
    }),
  ) as GithubAccountResponse;
}

export async function disconnectGithub(): Promise<void> {
  await call({ method: "DELETE" });
}
