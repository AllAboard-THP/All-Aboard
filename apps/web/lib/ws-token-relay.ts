import { NextResponse } from "next/server";

import { relayAuthenticatedFetch } from "@/lib/bff-relay";

/**
 * Public API origin for the browser WebSocket, read at runtime: the bundle
 * cannot know it (no build args in Docker). Bracket access keeps Next from
 * inlining it at build time.
 */
function runtimePublicApiUrl(): string | undefined {
  const raw = process.env["PUBLIC_API_URL"]?.trim();
  return raw ? raw.replace(/\/$/, "") : undefined;
}

/** Relays a ws-token route and adds `apiBaseUrl` when `PUBLIC_API_URL` is set. */
export async function relayWsToken(path: string): Promise<NextResponse> {
  const res = await relayAuthenticatedFetch(path);
  const apiBaseUrl = runtimePublicApiUrl();
  if (!res.ok || !apiBaseUrl) return res;
  const body = (await res.json()) as Record<string, unknown>;
  return NextResponse.json({ ...body, apiBaseUrl }, { status: res.status });
}
