import { relayAuthenticatedFetch } from "@/lib/bff-relay";

/** #241 lot 3 — save this browser's push subscription for the viewer. */
export async function POST(request: Request) {
  const body = await request.text();
  return relayAuthenticatedFetch("/me/push-subscriptions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: body.trim().length > 0 ? body : "{}",
  });
}

/** Remove it (`{ endpoint }`). */
export async function DELETE(request: Request) {
  const body = await request.text();
  return relayAuthenticatedFetch("/me/push-subscriptions", {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: body.trim().length > 0 ? body : "{}",
  });
}
