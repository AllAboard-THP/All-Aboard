import { relayAuthenticatedFetch } from "@/lib/bff-relay";

/** Devices allowed to sign without a prompt (ADR 0011 §3a). */
export async function GET() {
  return relayAuthenticatedFetch("/me/session-keys", { cache: "no-store" });
}

/** Registers this device's key: only its address leaves the browser. */
export async function POST(request: Request) {
  return relayAuthenticatedFetch("/me/session-keys", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: await request.text(),
    cache: "no-store",
  });
}
