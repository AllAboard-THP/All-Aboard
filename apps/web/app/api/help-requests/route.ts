import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getApiBaseUrl } from "@/lib/api-server";
import { revalidateAfterChange } from "@/lib/bff-relay";
import { CACHE_TAGS } from "@/lib/cache-tags";

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const token = cookieStore.get("access_token")?.value;
  if (!token) {
    return NextResponse.json({ error: "missing_token" }, { status: 401 });
  }
  const body = await request.text();
  const res = await fetch(`${getApiBaseUrl()}/help-requests`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    },
    body,
  });
  revalidateAfterChange(res, [CACHE_TAGS.helpRequests, CACHE_TAGS.subjects]);
  const text = await res.text();
  return new NextResponse(text, {
    status: res.status,
    headers: {
      "content-type":
        res.headers.get("content-type") ?? "application/json; charset=utf-8",
    },
  });
}
