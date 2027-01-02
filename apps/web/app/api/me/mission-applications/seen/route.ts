import { relayAuthenticatedFetch } from "@/lib/bff-relay";

/** The member read the answers to their applications to missions. */
export async function POST() {
  return relayAuthenticatedFetch("/me/mission-applications/seen", { method: "POST" });
}
