"use client";

import type { ConversationInboxItem } from "@allaboard/types";
import { useEffect, useState } from "react";

import { buildInboxWsUrl } from "@/lib/public-api-url";

const RECONNECT_MS = 3_000;
/** Groups a message and the read marker that follows it into one refetch. */
const REFETCH_DELAY_MS = 250;

function isInboxChanged(data: unknown): boolean {
  try {
    return (JSON.parse(String(data)) as { type?: unknown } | null)?.type === "inbox.changed";
  } catch {
    return false;
  }
}

/** Server-rendered inbox items, kept current by the `GET /me/ws` channel. */
export function useLiveInbox(initialItems: ConversationInboxItem[]): ConversationInboxItem[] {
  const [items, setItems] = useState(initialItems);

  useEffect(() => setItems(initialItems), [initialItems]);

  useEffect(() => {
    let disposed = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let refetchTimer: ReturnType<typeof setTimeout> | undefined;
    let openedBefore = false;
    let latestFetch = 0;

    async function refetch() {
      const id = ++latestFetch;
      try {
        const res = await fetch("/api/conversations", { cache: "no-store", credentials: "include" });
        if (!res.ok) return;
        const data = (await res.json()) as { items?: ConversationInboxItem[] };
        if (!disposed && id === latestFetch && data.items) setItems(data.items);
      } catch {
        /* the next event or reconnection tries again */
      }
    }

    function scheduleRefetch() {
      clearTimeout(refetchTimer);
      refetchTimer = setTimeout(() => void refetch(), REFETCH_DELAY_MS);
    }

    function reconnectLater() {
      if (!disposed) reconnectTimer = setTimeout(() => void connect(), RECONNECT_MS);
    }

    async function connect() {
      try {
        const res = await fetch("/api/me/ws-token", { cache: "no-store", credentials: "include" });
        // Signed out: stop, a new session renders the page again.
        if (res.status === 401) return;
        if (!res.ok) throw new Error(`ws-token ${res.status}`);
        const { token, apiBaseUrl } = (await res.json()) as { token: string; apiBaseUrl?: string };
        if (disposed) return;
        ws = new WebSocket(buildInboxWsUrl(token, apiBaseUrl));
        ws.onopen = () => {
          // Catch up on what happened while disconnected.
          if (openedBefore) scheduleRefetch();
          openedBefore = true;
        };
        ws.onmessage = (event) => {
          if (isInboxChanged(event.data)) scheduleRefetch();
        };
        ws.onclose = reconnectLater;
      } catch {
        reconnectLater();
      }
    }

    void connect();
    return () => {
      disposed = true;
      clearTimeout(reconnectTimer);
      clearTimeout(refetchTimer);
      ws?.close();
    };
  }, []);

  return items;
}
