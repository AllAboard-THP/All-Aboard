import { buildInboxWsUrl } from "@/lib/public-api-url";

const RECONNECT_MS = 3_000;
/** Groups a message and the read marker that follows it into one notification. */
const NOTIFY_DELAY_MS = 250;

type Listener = () => void;

/**
 * One `GET /me/ws` socket per tab, shared by everything that shows unread
 * messages (inbox, navbar). Open while at least one listener is subscribed.
 */
const listeners = new Set<Listener>();
let stopChannel: (() => void) | null = null;

function isInboxChanged(data: unknown): boolean {
  try {
    return (JSON.parse(String(data)) as { type?: unknown } | null)?.type === "inbox.changed";
  } catch {
    return false;
  }
}

function startChannel(): () => void {
  let disposed = false;
  let ws: WebSocket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  let notifyTimer: ReturnType<typeof setTimeout> | undefined;
  let openedBefore = false;

  function notifySoon() {
    clearTimeout(notifyTimer);
    notifyTimer = setTimeout(() => {
      for (const listener of [...listeners]) listener();
    }, NOTIFY_DELAY_MS);
  }

  function reconnectLater() {
    if (!disposed) reconnectTimer = setTimeout(() => void connect(), RECONNECT_MS);
  }

  function stop() {
    disposed = true;
    clearTimeout(reconnectTimer);
    clearTimeout(notifyTimer);
    ws?.close();
  }

  async function connect() {
    try {
      const res = await fetch("/api/me/ws-token", { cache: "no-store", credentials: "include" });
      if (disposed) return;
      if (res.status === 401) {
        // Signed out: stop. The next subscriber (new session) starts again.
        stop();
        if (stopChannel === stop) stopChannel = null;
        return;
      }
      if (!res.ok) throw new Error(`ws-token ${res.status}`);
      const { token, apiBaseUrl } = (await res.json()) as { token: string; apiBaseUrl?: string };
      if (disposed) return;
      ws = new WebSocket(buildInboxWsUrl(token, apiBaseUrl));
      ws.onopen = () => {
        // Catch up on what happened while disconnected.
        if (openedBefore) notifySoon();
        openedBefore = true;
      };
      ws.onmessage = (event) => {
        if (isInboxChanged(event.data)) notifySoon();
      };
      ws.onclose = reconnectLater;
    } catch {
      reconnectLater();
    }
  }

  void connect();
  return stop;
}

/** Calls `listener` when any conversation of the viewer changed. */
export function subscribeInboxChannel(listener: Listener): () => void {
  listeners.add(listener);
  stopChannel ??= startChannel();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stopChannel?.();
      stopChannel = null;
    }
  };
}
