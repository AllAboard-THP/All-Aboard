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
let channel: Channel | null = null;

type Channel = {
  stop: () => void;
  /** Calls these listeners once if the socket is open; if not, opening it does. */
  catchUp: (targets: Iterable<Listener>) => void;
};

function isInboxChanged(data: unknown): boolean {
  try {
    return (JSON.parse(String(data)) as { type?: unknown } | null)?.type === "inbox.changed";
  } catch {
    return false;
  }
}

function startChannel(): Channel {
  let disposed = false;
  let open = false;
  let ws: WebSocket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  let notifyTimer: ReturnType<typeof setTimeout> | undefined;
  const due = new Set<Listener>();

  function notifySoon(targets: Iterable<Listener>) {
    for (const listener of targets) due.add(listener);
    clearTimeout(notifyTimer);
    notifyTimer = setTimeout(() => {
      const ready = [...due].filter((listener) => listeners.has(listener));
      due.clear();
      for (const listener of ready) listener();
    }, NOTIFY_DELAY_MS);
  }

  /**
   * What these listeners show was read before the socket could report changes
   * (server render, lost connection), and nothing tells what they missed.
   */
  function catchUp(targets: Iterable<Listener>) {
    if (open) notifySoon(targets);
  }

  function reconnectLater() {
    if (!disposed) reconnectTimer = setTimeout(() => void connect(), RECONNECT_MS);
  }

  function stop() {
    disposed = true;
    open = false;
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
        if (channel === self) channel = null;
        return;
      }
      if (!res.ok) throw new Error(`ws-token ${res.status}`);
      const { token, apiBaseUrl } = (await res.json()) as { token: string; apiBaseUrl?: string };
      if (disposed) return;
      ws = new WebSocket(buildInboxWsUrl(token, apiBaseUrl));
      ws.onopen = () => {
        open = true;
        catchUp(listeners);
      };
      ws.onmessage = (event) => {
        if (isInboxChanged(event.data)) notifySoon(listeners);
      };
      ws.onclose = () => {
        open = false;
        reconnectLater();
      };
    } catch {
      reconnectLater();
    }
  }

  const self: Channel = { stop, catchUp };
  void connect();
  return self;
}

/**
 * Calls `listener` when any conversation of the viewer changed, and once when
 * the channel starts to listen for it: the changes before that sent no event.
 */
export function subscribeInboxChannel(listener: Listener): () => void {
  listeners.add(listener);
  if (channel) channel.catchUp([listener]);
  else channel = startChannel();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      channel?.stop();
      channel = null;
    }
  };
}
