import { relayAuthenticatedFetch } from "@/lib/bff-relay";

/** The member opened the list of missions. */
export async function POST() {
  return relayAuthenticatedFetch("/me/mission-alerts/seen", { method: "POST" });
}
