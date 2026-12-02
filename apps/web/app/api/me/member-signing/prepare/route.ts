import { relayAuthenticatedFetch } from "@/lib/bff-relay";

/** Builds the operation before the click; the browser only gets its hash. */
export async function POST() {
  return relayAuthenticatedFetch("/me/member-signing/prepare", {
    method: "POST",
    cache: "no-store",
  });
}
