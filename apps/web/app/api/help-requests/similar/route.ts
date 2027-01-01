import { relayPublicGet } from "@/lib/bff-relay";

/** Requests close to a title being typed (`GET /help-requests/similar?title=`). */
export async function GET(request: Request) {
  return relayPublicGet(request, "/help-requests/similar");
}
