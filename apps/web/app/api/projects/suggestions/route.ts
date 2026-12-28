import { relayAuthenticatedFetch } from "@/lib/bff-relay";

/** AI help of the project form (`POST /projects/suggestions`). */
export async function POST(request: Request) {
  return relayAuthenticatedFetch("/projects/suggestions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: await request.text(),
  });
}
