import type { ChatMessage, ChatSocketEvent, InboxChangedSocketEvent } from "@allaboard/types";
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

/** `GET /me/ws`: one entry per user, for the inbox. Not presence in a thread. */
const inboxSocketsByUser = new Map<string, Set<WebSocket>>();

export function subscribeToInbox(userId: string, socket: WebSocket): void {
  const sockets = inboxSocketsByUser.get(userId) ?? new Set<WebSocket>();
  sockets.add(socket);
  inboxSocketsByUser.set(userId, sockets);
}

export function unsubscribeFromInbox(userId: string, socket: WebSocket): void {
  const sockets = inboxSocketsByUser.get(userId);
  if (!sockets) return;
  sockets.delete(socket);
  if (sockets.size === 0) inboxSocketsByUser.delete(userId);
}

/** Tells these users' open inboxes and sidebar counts to refetch. */
export function broadcastInboxChanged(userIds: string[], conversationId?: string): void {
  const event: InboxChangedSocketEvent = {
    type: "inbox.changed",
    ...(conversationId ? { conversationId } : {}),
  };
  const payload = JSON.stringify(event);
  for (const userId of userIds) {
    for (const socket of inboxSocketsByUser.get(userId) ?? []) {
      if (socket.readyState === OPEN) socket.send(payload);
    }
  }
}

/** Test helper — reset in-memory hub between tests. */
export function resetChatBroadcastHub(): void {
  subscribersByConversation.clear();
  inboxSocketsByUser.clear();
}
