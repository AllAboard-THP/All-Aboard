import websocket from "@fastify/websocket";
import type { FastifyInstance } from "fastify";
import type { WebSocket } from "ws";
import type { AppDatabase } from "../db/client.js";
import {
  broadcastChatEventExcept,
  subscribeToConversation,
  unsubscribeFromConversation,
} from "../services/chat-broadcast.js";
import { canSendWith, loadBlockState } from "../services/chat-safety.js";
import {
  isConversationParticipant,
  loadOtherParticipant,
} from "../services/conversations.js";

/** At most one relayed "typing" per socket in this window (#241 lot 2). */
export const TYPING_RELAY_INTERVAL_MS = 3_000;
import { loadUserFromJwtSub } from "../services/user-profile.js";

type JwtPayload = { sub: string; role?: string };

export async function registerConversationWsRoutes(
  app: FastifyInstance,
  db: AppDatabase | null,
) {
  await app.register(websocket);

  app.get(
    "/conversations/:id/ws",
    { websocket: true },
    (socket: WebSocket, request) => {
      void (async () => {
        if (!db) {
          socket.close(4503, "database_unavailable");
          return;
        }

        const { id: conversationId } = request.params as { id: string };
        const query = request.query as { token?: string };
        const token =
          (typeof query.token === "string" ? query.token.trim() : "") ||
          request.cookies?.access_token;

        if (!token) {
          socket.close(4401, "unauthorized");
          return;
        }

        let payload: JwtPayload;
        try {
          payload = await app.jwt.verify<JwtPayload>(token);
        } catch {
          socket.close(4401, "unauthorized");
          return;
        }

        const user = await loadUserFromJwtSub(db, payload.sub);
        if (!user) {
          socket.close(4401, "unauthorized");
          return;
        }

        const allowed = await isConversationParticipant(
          db,
          conversationId,
          user.id,
        );
        if (!allowed) {
          socket.close(4403, "forbidden");
          return;
        }

        subscribeToConversation(conversationId, socket, user.id);
        socket.on("close", () => {
          unsubscribeFromConversation(conversationId, socket);
        });

        // #241 lot 2: the only client frame is `{ "type": "typing" }`. It is
        // relayed to the other participant, throttled, never stored, and
        // dropped while a block holds. Anything else is ignored.
        let lastTypingAt = 0;
        socket.on("message", (raw) => {
          let frame: unknown;
          try {
            frame = JSON.parse(String(raw));
          } catch {
            return;
          }
          if ((frame as { type?: unknown } | null)?.type !== "typing") return;
          const now = Date.now();
          if (now - lastTypingAt < TYPING_RELAY_INTERVAL_MS) return;
          lastTypingAt = now;
          void (async () => {
            const other = await loadOtherParticipant(db, conversationId, user.id);
            if (other && !canSendWith(await loadBlockState(db, user.id, other.id))) {
              return;
            }
            broadcastChatEventExcept(
              conversationId,
              { type: "conversation.typing", conversationId, userId: user.id },
              socket,
            );
          })().catch(() => undefined);
        });
      })();
    },
  );
}
