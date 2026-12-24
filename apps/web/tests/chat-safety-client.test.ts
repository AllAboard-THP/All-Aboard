import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@allaboard/types";

import { parseAdminChatReportsResponse, parseMessagesListResponse } from "@/lib/api-server";
import {
  applyMessageDeletion,
  applyMessageEdit,
  asDeletedMessage,
  parseMessageDeletedEvent,
} from "@/lib/chat-safety-client";
import { mapApiError } from "@/lib/map-api-error";

const video: ChatMessage = {
  id: "m1",
  kind: "video",
  body: "Regarde",
  attachment: { url: "https://r2/v.webm", mimeType: "video/webm", sizeBytes: 10, durationMs: 4000 },
  userId: "u1",
  userName: "Bob",
  createdAt: "2026-12-18T10:00:00Z",
  type: "message",
  annotationCount: 2,
  unreadAnnotationCount: 1,
};

describe("chat safety client (#241)", () => {
  it("parses message.deleted events and ignores other payloads", () => {
    expect(
      parseMessageDeletedEvent({
        type: "message.deleted",
        conversationId: "c1",
        messageId: "m1",
        deletedAt: "2026-12-18T11:00:00Z",
      }),
    ).toEqual({
      type: "message.deleted",
      conversationId: "c1",
      messageId: "m1",
      deletedAt: "2026-12-18T11:00:00Z",
    });
    expect(parseMessageDeletedEvent(video)).toBeNull();
    expect(parseMessageDeletedEvent({ type: "message.deleted", messageId: 3 })).toBeNull();
  });

  it("edits and deletes a message in the replies that quote it too", () => {
    const text = (id: string, body: string, replyTo?: string): ChatMessage => ({
      id,
      kind: "text",
      body,
      userId: "u1",
      userName: "Bob",
      createdAt: "2026-12-18T10:00:00Z",
      type: "message",
      ...(replyTo
        ? {
            replyTo: {
              id: replyTo,
              userId: "u1",
              userName: "Bob",
              kind: "text",
              deleted: false,
              excerpt: `Text of ${replyTo}`,
            },
          }
        : {}),
    });
    const list = [text("a", "Text of a"), text("b", "On a", "a"), text("c", "On b", "b")];

    // Cut like `excerptOf` in the API: 140 characters, then an ellipsis.
    const edited = applyMessageEdit(list, { id: "a", body: "x".repeat(150), editedAt: "later" });
    expect(edited[0]).toMatchObject({ body: "x".repeat(150), editedAt: "later" });
    expect(edited[1]!.replyTo!.excerpt).toBe(`${"x".repeat(140)}…`);
    expect(edited[1]!.body).toBe("On a");
    expect(edited[2]).toBe(list[2]);

    const deleted = applyMessageDeletion(list, "a", "later");
    expect(deleted[0]!.body).toBeUndefined();
    expect(deleted[1]!.replyTo).toMatchObject({ id: "a", userName: "Bob", deleted: true });
    expect(deleted[1]!.replyTo!.excerpt).toBeUndefined();
    expect(deleted[2]).toBe(list[2]);
  });

  it("turns a message into its placeholder", () => {
    expect(asDeletedMessage(video, "2026-12-18T11:00:00Z")).toEqual({
      id: "m1",
      kind: "video",
      userId: "u1",
      userName: "Bob",
      createdAt: "2026-12-18T10:00:00Z",
      type: "message",
      deletedAt: "2026-12-18T11:00:00Z",
    });
  });

  it("keeps the block state and deleted messages from the messages page", () => {
    const page = parseMessagesListResponse({
      items: [{ ...asDeletedMessage(video, "2026-12-18T11:00:00Z") }],
      pagination: { page: 1, limit: 50, total: 1 },
      blockedByMe: true,
      canSend: false,
    });
    expect(page).toMatchObject({ blockedByMe: true, canSend: false });
    expect(page.items[0]?.deletedAt).toBe("2026-12-18T11:00:00Z");
  });

  it("validates admin chat reports", () => {
    const report = {
      id: "r1",
      reason: "spam",
      status: "open",
      createdAt: "2026-12-18T10:00:00Z",
      conversationId: "c1",
      reporter: { id: "u1", displayName: "Alice", email: "a@x" },
      reportedUser: { id: "u2", displayName: "Bob", email: "b@x" },
      message: { id: "m1", kind: "text", body: "Buy now", createdAt: "2026-12-18T09:00:00Z", deletedSince: false },
    };
    expect(parseAdminChatReportsResponse({ items: [report] }).items).toHaveLength(1);
    expect(() =>
      parseAdminChatReportsResponse({ items: [{ ...report, reporter: { id: "u1" } }] }),
    ).toThrow();
  });

  it("maps the new API error codes", () => {
    expect(mapApiError({ status: 403, body: { error: "blocked" } })).toBe("blocked");
    expect(mapApiError({ status: 409, body: { error: "already_reported" } })).toBe("alreadyReported");
    expect(mapApiError({ status: 409, body: { error: "message_deleted" } })).toBe("messageDeleted");
  });
});
