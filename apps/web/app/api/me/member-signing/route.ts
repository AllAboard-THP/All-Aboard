import { relayAuthenticatedFetch } from "@/lib/bff-relay";

/** What the member still has to sign on Intuition (ADR 0011 §3). */
export async function GET() {
  return relayAuthenticatedFetch("/me/member-signing", { cache: "no-store" });
}
