import { relayAuthenticatedFetch } from "@/lib/bff-relay";

/** The member saw who accepted their requests. */
export async function POST() {
  return relayAuthenticatedFetch("/me/connections/seen", { method: "POST" });
}
