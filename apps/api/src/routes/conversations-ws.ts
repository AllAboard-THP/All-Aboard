import websocket from "@fastify/websocket";
import type { FastifyInstance } from "fastify";
import type { WebSocket } from "ws";
import { isUuid } from "../auth/passkey/config.js";
import type { AppDatabase } from "../db/client.js";
import {
  broadcastChatEventExcept,
  subscribeToConversation,
  subscribeToInbox,
  unsubscribeFromConversation,
  unsubscribeFromInbox,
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

/** Proxies (Cloudflare: 100 s) drop sockets that stay silent. */
export const WS_PING_INTERVAL_MS = 30_000;

/** Pings the browser, which answers by itself, until the socket closes. */
function keepAlive(socket: WebSocket): void {
  const timer = setInterval(() => {
    if (socket.readyState === socket.OPEN) socket.ping();
  }, WS_PING_INTERVAL_MS);
  socket.on("close", () => clearInterval(timer));
}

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

        // A malformed id would make the query fail outside any error handler.
        const allowed =
          isUuid(conversationId) &&
          (await isConversationParticipant(db, conversationId, user.id));
        if (!allowed) {
          socket.close(4403, "forbidden");
          return;
        }

        // The browser left during the checks above: "close" already fired.
        if (socket.readyState !== socket.OPEN) return;
        subscribeToConversation(conversationId, socket, user.id);
        keepAlive(socket);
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

  /** Inbox channel: `inbox.changed` for any conversation of the viewer. */
  app.get("/me/ws", { websocket: true }, (socket: WebSocket, request) => {
    void (async () => {
      if (!db) {
        socket.close(4503, "database_unavailable");
        return;
      }
      const { token } = request.query as { token?: string };
      let user;
      try {
        const payload = await app.jwt.verify<JwtPayload>(token ?? "");
        user = await loadUserFromJwtSub(db, payload.sub);
      } catch {
        user = null;
      }
      if (!user) {
        socket.close(4401, "unauthorized");
        return;
      }
      if (socket.readyState !== socket.OPEN) return;
      const userId = user.id;
      subscribeToInbox(userId, socket);
      keepAlive(socket);
      socket.on("close", () => unsubscribeFromInbox(userId, socket));
    })();
  });
}
