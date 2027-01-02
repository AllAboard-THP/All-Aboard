import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cookies } from "next/headers";
import type { ChatMessage } from "@allaboard/types";

import { PATCH as messagePatch } from "@/app/api/conversations/[id]/messages/[messageId]/route";
import {
  DELETE as reactionDelete,
  PUT as reactionPut,
} from "@/app/api/conversations/[id]/messages/[messageId]/reactions/[emoji]/route";
import { parseMessagesListResponse } from "@/lib/api-server";
import { buildChatMediaFormData, parseChatWsMessage } from "@/lib/chat-client";
import {
  applyReactionEvent,
  editChatMessage,
  parseConversationReadEvent,
  parseConversationTypingEvent,
  parseMessageReactionsEvent,
  parseMessageUpdatedEvent,
  setChatReaction,
} from "@/lib/chat-safety-client";

vi.mock("@/lib/api-server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-server")>();
  return { ...actual, getApiBaseUrl: () => "http://api.test:4000" };
});
vi.mock("next/headers", () => ({ cookies: vi.fn() }));

const HEART = "\u2764\uFE0F";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("chat lot 2 web (#241)", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    vi.mocked(cookies).mockResolvedValue({
      get: (name: string) => (name === "access_token" ? { value: "jwt" } : undefined),
    } as Awaited<ReturnType<typeof cookies>>);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("relays edits and reactions, re-encoding the emoji", async () => {
    fetchMock.mockResolvedValueOnce(json({ item: { id: "m1" } }));
    const body = JSON.stringify({ body: "Corrigé" });
    await messagePatch(new Request("http://x", { method: "PATCH", body }), {
      params: Promise.resolve({ id: "c1", messageId: "m1" }),
    });
    expect(fetchMock.mock.calls[0]).toEqual([
      "http://api.test:4000/conversations/c1/messages/m1",
      expect.objectContaining({ method: "PATCH", body }),
    ]);

    fetchMock.mockResolvedValueOnce(json({ reactions: [] }));
    // Next hands the route the decoded segment.
    await reactionPut(new Request("http://x", { method: "PUT" }), {
      params: Promise.resolve({ id: "c1", messageId: "m1", emoji: HEART }),
    });
    expect(fetchMock.mock.calls[1]![0]).toBe(
      "http://api.test:4000/conversations/c1/messages/m1/reactions/%E2%9D%A4%EF%B8%8F",
    );
    fetchMock.mockResolvedValueOnce(json({ reactions: [] }));
    await reactionDelete(new Request("http://x", { method: "DELETE" }), {
      params: Promise.resolve({ id: "c1", messageId: "m1", emoji: "👍" }),
    });
    expect(fetchMock.mock.calls[2]![1]).toMatchObject({ method: "DELETE" });
  });

  it("calls the BFF from the browser client", async () => {
    fetchMock.mockResolvedValueOnce(json({ item: { id: "m1", body: "x" } }));
    await editChatMessage("c1", "m1", "x");
    expect(fetchMock.mock.calls[0]).toEqual([
      "/api/conversations/c1/messages/m1",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ body: "x" }) }),
    ]);
    fetchMock.mockResolvedValueOnce(json({ reactions: [] }));
    await setChatReaction("c1", "m1", "✅", false);
    expect(fetchMock.mock.calls[1]).toEqual([
      "/api/conversations/c1/messages/m1/reactions/%E2%9C%85",
      expect.objectContaining({ method: "DELETE" }),
    ]);
  });

  it("parses the lot 2 socket events", () => {
    expect(parseMessageUpdatedEvent({ type: "message.updated", conversationId: "c1", item: { id: "m1", body: "x", editedAt: "t" } })?.item.body).toBe("x");
    expect(parseMessageUpdatedEvent({ type: "message.updated", conversationId: "c1", item: null })).toBeNull();
    expect(
      parseMessageReactionsEvent({
        type: "message.reactions", conversationId: "c1", messageId: "m1", userId: "u2", emoji: HEART, added: true,
        counts: [{ emoji: HEART, count: 1 }, { emoji: "🎉", count: 4 }],
      })?.counts,
    ).toEqual([{ emoji: HEART, count: 1 }]);
    expect(parseMessageReactionsEvent({ type: "message.reactions", emoji: "🎉" })).toBeNull();
    expect(parseConversationReadEvent({ type: "conversation.read", conversationId: "c1", userId: "u2", lastReadAt: "t" })).toMatchObject({ userId: "u2" });
    expect(parseConversationTypingEvent({ type: "conversation.typing", conversationId: "c1", userId: "u2" })).toMatchObject({ userId: "u2" });
    expect(parseConversationTypingEvent({ type: "conversation.read" })).toBeNull();
  });

  it("keeps the viewer's own reactions when counts arrive", () => {
    const current: ChatMessage["reactions"] = [{ emoji: "👍", count: 1, mine: true }];
    const base = { type: "message.reactions" as const, conversationId: "c1", messageId: "m1" };
    // Someone else adds ❤️: 👍 stays mine.
    expect(
      applyReactionEvent(current, { ...base, userId: "u2", emoji: HEART, added: true, counts: [{ emoji: "👍", count: 1 }, { emoji: HEART, count: 1 }] }, "me"),
    ).toEqual([{ emoji: "👍", count: 1, mine: true }, { emoji: HEART, count: 1, mine: false }]);
    // The viewer removes 👍 from another tab.
    expect(applyReactionEvent(current, { ...base, userId: "me", emoji: "👍", added: false, counts: [] }, "me")).toEqual([]);
  });

  it("keeps replyTo and editedAt on live messages, and peerLastReadAt on pages", () => {
    const message = parseChatWsMessage({
      type: "message", id: "m2", kind: "text", body: "Oui", userId: "u2", userName: "Bob", createdAt: "t",
      editedAt: "t2",
      replyTo: { id: "m1", userId: "u1", userName: "Alice", kind: "text", excerpt: "Tu peux ?", deleted: false },
    });
    expect(message).toMatchObject({ editedAt: "t2", replyTo: { id: "m1", excerpt: "Tu peux ?" } });
    const page = parseMessagesListResponse({ items: [], pagination: { page: 1, limit: 50, total: 0 }, peerLastReadAt: "t3" });
    expect(page.peerLastReadAt).toBe("t3");
  });

  it("sends replyToMessageId with a media message", () => {
    const form = buildChatMediaFormData({
      kind: "audio", blob: new Blob(["x"], { type: "audio/webm" }), mimeType: "audio/webm",
      durationMs: 1000, source: "microphone", replyToMessageId: "m1",
    });
    expect(form.get("replyToMessageId")).toBe("m1");
  });
});
