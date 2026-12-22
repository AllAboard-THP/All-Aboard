import { relayWsToken } from "@/lib/ws-token-relay";

export const dynamic = "force-dynamic";

/** Token for the inbox WebSocket (`GET /me/ws` on the API). */
export async function GET() {
  return relayWsToken("/me/ws-token");
}
