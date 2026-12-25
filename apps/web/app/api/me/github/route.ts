import { relayAuthenticatedFetch } from "@/lib/bff-relay";

/** GitHub account of the member (projects.md, slice 14). */
export function GET() {
  return relayAuthenticatedFetch("/me/github", { cache: "no-store" });
}

export async function PATCH(request: Request) {
  return relayAuthenticatedFetch("/me/github", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: await request.text(),
  });
}

export function DELETE() {
  return relayAuthenticatedFetch("/me/github", { method: "DELETE" });
}
