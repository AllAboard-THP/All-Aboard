import { relayAuthenticatedFetch } from "@/lib/bff-relay";

/** Google account that signs in to the account of the member (ADR 0007). */
export function GET() {
  return relayAuthenticatedFetch("/me/google", { cache: "no-store" });
}
