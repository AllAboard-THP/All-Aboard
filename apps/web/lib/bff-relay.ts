import { revalidateTag } from "next/cache";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getApiBaseUrl } from "@/lib/api-server";
import type { CacheTag } from "@/lib/cache-tags";

/** Clears the cached reads that a change made out of date, once the API accepted it. */
export function revalidateAfterChange(res: Response, tags: CacheTag[]): void {
  if (!res.ok) return;
  for (const tag of tags) {
    revalidateTag(tag);
  }
}

/** Relaie le corps JSON et le status upstream (routes authentifiées ou publiques). */
export function relayJsonResponse(res: Response): NextResponse {
  return new NextResponse(res.body, {
    status: res.status,
    headers: {
      "content-type":
        res.headers.get("content-type") ?? "application/json; charset=utf-8",
    },
  });
}

/** Relaie corps + en-têtes Set-Cookie (login, register, logout). */
export function relayJsonWithCookies(res: Response): NextResponse {
  const out = new NextResponse(res.body, { status: res.status });
  const setCookies = res.headers.getSetCookie?.() ?? [];
  for (const c of setCookies) {
    out.headers.append("Set-Cookie", c);
  }
  const ct = res.headers.get("content-type");
  if (ct) {
    out.headers.set("content-type", ct);
  }
  return out;
}

/** Relaie redirect upstream + Set-Cookie (OAuth callback). */
export function relayRedirectWithCookies(res: Response): NextResponse {
  const location = res.headers.get("location");
  const out = new NextResponse(null, {
    status: res.status === 200 ? 302 : res.status,
    headers: location ? { location } : undefined,
  });
  const setCookies = res.headers.getSetCookie?.() ?? [];
  for (const c of setCookies) {
    out.headers.append("Set-Cookie", c);
  }
  return out;
}

export async function getAccessToken(): Promise<string | undefined> {
  const cookieStore = await cookies();
  return cookieStore.get("access_token")?.value;
}

export function missingTokenResponse(): NextResponse {
  return NextResponse.json({ error: "missing_token" }, { status: 401 });
}

/** Forwards the incoming request query string to an upstream path. */
export function upstreamQuerySuffix(request: Request): string {
  const qs = new URL(request.url).searchParams.toString();
  return qs.length > 0 ? `?${qs}` : "";
}

function isMultipartContentType(
  contentType: string | null,
): contentType is string {
  return (
    typeof contentType === "string" &&
    contentType.toLowerCase().includes("multipart/form-data")
  );
}

/** Authenticated POST relay — forwards multipart body stream without parsing (message media). */
export async function relayAuthenticatedMultipart(
  path: string,
  request: Request,
): Promise<NextResponse> {
  const token = await getAccessToken();
  if (!token) {
    return missingTokenResponse();
  }

  const contentType = request.headers.get("content-type");
  if (!isMultipartContentType(contentType)) {
    return NextResponse.json({ error: "invalid_content_type" }, { status: 400 });
  }

  const headers: Record<string, string> = {
    authorization: `Bearer ${token}`,
    "content-type": contentType,
  };
  const contentLength = request.headers.get("content-length");
  if (contentLength) {
    headers["content-length"] = contentLength;
  }

  const init = {
    method: "POST",
    headers,
    body: request.body,
    duplex: "half",
  } as RequestInit;

  const res = await fetch(`${getApiBaseUrl()}${path}`, init);
  return relayJsonResponse(res);
}

/**
 * Authenticated relay — Bearer from `access_token` cookie.
 * `changes` lists the cached reads that the request makes out of date.
 */
export async function relayAuthenticatedFetch(
  path: string,
  init: RequestInit = {},
  changes: CacheTag[] = [],
): Promise<NextResponse> {
  const token = await getAccessToken();
  if (!token) {
    return missingTokenResponse();
  }
  const extra =
    init.headers instanceof Headers
      ? Object.fromEntries(init.headers.entries())
      : ((init.headers as Record<string, string> | undefined) ?? {});
  const res = await fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    headers: {
      ...extra,
      authorization: `Bearer ${token}`,
    },
  });
  revalidateAfterChange(res, changes);
  return relayJsonResponse(res);
}

/** Public GET relay with query string passthrough. */
export async function relayPublicGet(
  request: Request,
  upstreamPath: string,
): Promise<NextResponse> {
  const res = await fetch(
    `${getApiBaseUrl()}${upstreamPath}${upstreamQuerySuffix(request)}`,
    { cache: "no-store" },
  );
  return relayJsonResponse(res);
}

function normalizeRelayJsonBody(body: string): string {
  return body.trim().length > 0 ? body : "{}";
}

/** POST JSON relay (no auth). */
export async function relayPostJson(
  upstreamPath: string,
  body: string,
): Promise<NextResponse> {
  const res = await fetch(`${getApiBaseUrl()}${upstreamPath}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: normalizeRelayJsonBody(body),
  });
  return relayJsonResponse(res);
}

/** POST JSON relay that forwards upstream Set-Cookie (auth verify). */
export async function relayPostJsonWithCookies(
  upstreamPath: string,
  body: string,
): Promise<NextResponse> {
  const res = await fetch(`${getApiBaseUrl()}${upstreamPath}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: normalizeRelayJsonBody(body),
  });
  return relayJsonWithCookies(res);
}
