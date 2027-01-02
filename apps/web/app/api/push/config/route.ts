import { relayPublicGet } from "@/lib/bff-relay";

/** #241 lot 3 — is web push on, and its VAPID public key. */
export async function GET(request: Request) {
  return relayPublicGet(request, "/push/config");
}
