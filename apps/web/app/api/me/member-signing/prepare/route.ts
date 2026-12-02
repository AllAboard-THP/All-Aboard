import { relayAuthenticatedFetch } from "@/lib/bff-relay";

/** Builds the operation (for the passkey, or for this device's session key). */
export async function POST(request: Request) {
  const body = await request.text();
  return relayAuthenticatedFetch("/me/member-signing/prepare", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: body || "{}",
    cache: "no-store",
  });
}
