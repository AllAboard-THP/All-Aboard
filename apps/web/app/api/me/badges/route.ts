import { relayAuthenticatedFetch } from "@/lib/bff-relay";

export const dynamic = "force-dynamic";

/** Navbar counters, refetched when the inbox channel reports a change. */
export async function GET() {
  return relayAuthenticatedFetch("/me/badges", { cache: "no-store" });
}
