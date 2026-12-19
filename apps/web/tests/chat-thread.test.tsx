import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ChatThread } from "@/components/features/chat-thread";
import { renderWithI18n } from "./i18n-test-utils";

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

class MockWebSocket {
  static latest: MockWebSocket | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  url: string;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.latest = this;
  }

  close() {}
}

afterEach(() => {
  cleanup();
  MockWebSocket.latest = null;
  vi.unstubAllGlobals();
});

describe("ChatThread WebSocket", () => {
  it("renders a voice attachment and ignores media without a file", async () => {
    Element.prototype.scrollIntoView = () => {};
    vi.stubGlobal("WebSocket", MockWebSocket);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/ws-token")) {
          return new Response(JSON.stringify({ token: "tok", expiresIn: 60 }), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({ ok: true, lastReadAt: "2026-07-07T10:00:00.000Z" }), {
          status: 200,
        });
      }),
    );

    renderWithI18n(
      <ChatThread
        conversationId="conv-1"
        initialMessages={[]}
        currentUser={{ userId: "me", displayName: "Bob Dev" }}
        locale="fr"
        peerDisplayName="Alice Mentor"
      />,
    );

    await waitFor(() => {
      expect(MockWebSocket.latest?.onmessage).toBeTypeOf("function");
    });

    const socket = MockWebSocket.latest;
    expect(socket).toBeTruthy();
    socket!.onmessage?.({
      data: JSON.stringify({
        type: "message",
        id: "ws-audio-invalid",
        kind: "audio",
        body: "audio-sans-fichier",
        userId: "peer",
        userName: "Alice Mentor",
        createdAt: "2026-07-07T10:00:00.000Z",
      }),
    });
    socket!.onmessage?.({
      data: JSON.stringify({
        type: "message",
        id: "ws-audio-ok",
        kind: "audio",
        userId: "peer",
        userName: "Alice Mentor",
        createdAt: "2026-07-07T10:00:01.000Z",
        attachment: {
          url: "/uploads/messages/fixture-voice.webm",
          mimeType: "audio/webm",
          sizeBytes: 5,
          durationMs: 1500,
          source: "microphone",
        },
      }),
    });

    const audio = await screen.findByLabelText("Message vocal");
    expect(audio.getAttribute("src")).toBe("/uploads/messages/fixture-voice.webm");
    expect(screen.queryByText("audio-sans-fichier")).toBeNull();
  });

  it("turns a message into its placeholder on message.deleted (#241)", async () => {
    Element.prototype.scrollIntoView = () => {};
    vi.stubGlobal("WebSocket", MockWebSocket);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes("/ws-token")
          ? new Response(JSON.stringify({ token: "tok", expiresIn: 60 }), { status: 200 })
          : new Response(JSON.stringify({ ok: true }), { status: 200 }),
      ),
    );

    renderWithI18n(
      <ChatThread
        conversationId="conv-1"
        initialMessages={[
          {
            id: "m-1",
            kind: "text",
            body: "Message à supprimer",
            userId: "peer",
            userName: "Alice Mentor",
            createdAt: "2026-07-07T10:00:00.000Z",
            type: "message",
          },
        ]}
        currentUser={{ userId: "me", displayName: "Bob Dev" }}
        locale="fr"
        peerDisplayName="Alice Mentor"
        peerId="peer"
      />,
    );
    expect(screen.getByText("Message à supprimer")).toBeTruthy();
    await waitFor(() => {
      expect(MockWebSocket.latest?.onmessage).toBeTypeOf("function");
    });
    MockWebSocket.latest!.onmessage?.({
      data: JSON.stringify({
        type: "message.deleted",
        conversationId: "conv-1",
        messageId: "m-1",
        deletedAt: "2026-07-07T10:05:00.000Z",
      }),
    });

    expect(await screen.findByText("Message supprimé")).toBeTruthy();
    expect(screen.queryByText("Message à supprimer")).toBeNull();
  });

  it("replaces the composer with a notice while a block holds (#241)", () => {
    Element.prototype.scrollIntoView = () => {};
    vi.stubGlobal("WebSocket", MockWebSocket);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));

    renderWithI18n(
      <ChatThread
        conversationId="conv-1"
        initialMessages={[]}
        currentUser={{ userId: "me", displayName: "Bob Dev" }}
        locale="fr"
        peerDisplayName="Alice Mentor"
        peerId="peer"
        blockedByMe={false}
        canSend={false}
      />,
    );

    expect(screen.getByTestId("chat-blocked-notice").textContent).toContain(
      "Vous ne pouvez pas répondre",
    );
    expect(screen.queryByTestId("chat-blocked-unblock")).toBeNull();
  });

  it("shows edits, Seen and typing from the socket (#241 lot 2)", async () => {
    Element.prototype.scrollIntoView = () => {};
    vi.stubGlobal("WebSocket", MockWebSocket);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes("/ws-token")
          ? new Response(JSON.stringify({ token: "tok", expiresIn: 60 }), { status: 200 })
          : new Response(JSON.stringify({ ok: true }), { status: 200 }),
      ),
    );

    renderWithI18n(
      <ChatThread
        conversationId="conv-1"
        initialMessages={[
          {
            id: "m-1",
            kind: "text",
            body: "Rendez-vous à 14h",
            userId: "me",
            userName: "Bob Dev",
            createdAt: "2026-07-07T10:00:00.000Z",
            type: "message",
          },
        ]}
        currentUser={{ userId: "me", displayName: "Bob Dev" }}
        locale="fr"
        peerDisplayName="Alice Mentor"
        peerId="peer"
      />,
    );
    await waitFor(() => {
      expect(MockWebSocket.latest?.onmessage).toBeTypeOf("function");
    });
    expect(screen.queryByTestId("chat-message-seen")).toBeNull();
    const send = (event: unknown) =>
      MockWebSocket.latest!.onmessage?.({ data: JSON.stringify(event) });

    send({
      type: "message.updated",
      conversationId: "conv-1",
      item: { id: "m-1", body: "Rendez-vous à 15h", editedAt: "2026-07-07T10:01:00.000Z" },
    });
    expect(await screen.findByText("Rendez-vous à 15h")).toBeTruthy();
    expect(screen.getByTestId("chat-message-edited").textContent).toContain("modifié");

    send({ type: "conversation.read", conversationId: "conv-1", userId: "peer", lastReadAt: "2026-07-07T10:02:00.000Z" });
    expect((await screen.findByTestId("chat-message-seen")).textContent).toContain("Vu");

    send({ type: "conversation.typing", conversationId: "conv-1", userId: "peer" });
    expect((await screen.findByTestId("chat-typing")).textContent).toContain("Alice Mentor écrit");
  });

  it("opens on a search hit and highlights it instead of scrolling to the bottom (#241 lot 3)", () => {
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.id || this.tagName);
    };
    vi.stubGlobal("WebSocket", MockWebSocket);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    const message = (id: string, body: string) => ({
      id,
      kind: "text" as const,
      body,
      userId: "peer",
      userName: "Alice Mentor",
      createdAt: "2026-07-07T10:00:00.000Z",
      type: "message" as const,
    });

    renderWithI18n(
      <ChatThread
        conversationId="conv-1"
        initialMessages={[message("m-1", "Le message trouvé"), message("m-2", "Plus récent")]}
        currentUser={{ userId: "me", displayName: "Bob Dev" }}
        locale="fr"
        peerDisplayName="Alice Mentor"
        focusMessageId="m-1"
      />,
    );

    expect(scrolled[0]).toBe("chat-message-m-1");
    expect(document.getElementById("chat-message-m-1")?.dataset.highlight).toBe("true");
  });
});
