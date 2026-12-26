import { relayAuthenticatedFetch } from "@/lib/bff-relay";

export async function POST(request: Request) {
  const body = await request.text();
  return relayAuthenticatedFetch("/projects", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: body.trim().length > 0 ? body : "{}",
  });
}
