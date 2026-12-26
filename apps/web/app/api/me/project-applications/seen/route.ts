import { relayAuthenticatedFetch } from "@/lib/bff-relay";

/** The member read the answers to their applications. */
export async function POST() {
  return relayAuthenticatedFetch("/me/project-applications/seen", { method: "POST" });
}
