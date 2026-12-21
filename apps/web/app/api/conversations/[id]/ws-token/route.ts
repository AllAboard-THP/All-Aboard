import { NextResponse } from "next/server";

import { relayAuthenticatedFetch } from "@/lib/bff-relay";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Public API origin for the browser WebSocket, read at runtime: the bundle
 * cannot know it (no build args in Docker). Bracket access keeps Next from
 * inlining it at build time.
 */
function runtimePublicApiUrl(): string | undefined {
  const raw = process.env["PUBLIC_API_URL"]?.trim();
  return raw ? raw.replace(/\/$/, "") : undefined;
}

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  const res = await relayAuthenticatedFetch(
    `/conversations/${encodeURIComponent(id)}/ws-token`,
  );
  const apiBaseUrl = runtimePublicApiUrl();
  if (!res.ok || !apiBaseUrl) return res;
  const body = (await res.json()) as Record<string, unknown>;
  return NextResponse.json({ ...body, apiBaseUrl }, { status: res.status });
}
