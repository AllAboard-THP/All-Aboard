"use client";

import type { ConversationInboxItem } from "@allaboard/types";

import { useLiveValue } from "@/lib/use-live-value";

async function loadInbox(): Promise<ConversationInboxItem[] | null> {
  const res = await fetch("/api/conversations", { cache: "no-store", credentials: "include" });
  if (!res.ok) return null;
  return ((await res.json()) as { items?: ConversationInboxItem[] }).items ?? null;
}

/** Server-rendered inbox items, kept current by the inbox channel. */
export function useLiveInbox(initialItems: ConversationInboxItem[]): ConversationInboxItem[] {
  return useLiveValue(initialItems, loadInbox);
}
