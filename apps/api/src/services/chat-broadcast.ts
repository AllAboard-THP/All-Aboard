import type { ChatMessage, ChatSocketEvent } from "@allaboard/types";
import type { WebSocket } from "ws";

const OPEN = 1;

const subscribersByConversation = new Map<string, Set<WebSocket>>();
/** #241 lot 3: who is on each socket, to skip pushes to people in the thread. */
const userBySocket = new WeakMap<WebSocket, string>();

export function subscribeToConversation(
  conversationId: string,
  socket: WebSocket,
  userId?: string,
): void {
  if (userId) userBySocket.set(socket, userId);
  let sockets = subscribersByConversation.get(conversationId);
  if (!sockets) {
    sockets = new Set();
    subscribersByConversation.set(conversationId, sockets);
  }
  sockets.add(socket);
}

export function unsubscribeFromConversation(
  conversationId: string,
  socket: WebSocket,
): void {
  const sockets = subscribersByConversation.get(conversationId);
  if (!sockets) return;
  sockets.delete(socket);
  if (sockets.size === 0) {
    subscribersByConversation.delete(conversationId);
  }
}

export function broadcastChatMessage(
  conversationId: string,
  message: ChatMessage,
): void {
  broadcastChatEvent(conversationId, message);
}

/** Sends any conversation event: a message, or an annotation change (#197). */
export function broadcastChatEvent(
  conversationId: string,
  event: ChatSocketEvent,
): void {
  const sockets = subscribersByConversation.get(conversationId);
  if (!sockets?.size) return;
  const payload = JSON.stringify(event);
  for (const socket of sockets) {
    if (socket.readyState === OPEN) {
      socket.send(payload);
    }
  }
}

/** Sends an event to every socket of the conversation but `except` (#241 typing). */
export function broadcastChatEventExcept(
  conversationId: string,
  event: ChatSocketEvent,
  except: WebSocket,
): void {
  const sockets = subscribersByConversation.get(conversationId);
  if (!sockets?.size) return;
  const payload = JSON.stringify(event);
  for (const socket of sockets) {
    if (socket !== except && socket.readyState === OPEN) {
      socket.send(payload);
    }
  }
}

/** The user has this conversation open (a live socket) on this API instance. */
export function isUserWatchingConversation(
  conversationId: string,
  userId: string,
): boolean {
  const sockets = subscribersByConversation.get(conversationId);
  if (!sockets) return false;
  for (const socket of sockets) {
    if (socket.readyState === OPEN && userBySocket.get(socket) === userId) return true;
  }
  return false;
}

/** Test helper — reset in-memory hub between tests. */
export function resetChatBroadcastHub(): void {
  subscribersByConversation.clear();
}
