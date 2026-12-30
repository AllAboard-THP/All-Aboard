import type { ChatMessage } from "@allaboard/types";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ChatThread } from "@/components/features/chat-thread";
import { renderWithI18n } from "./i18n-test-utils";

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  Link: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

class MockWebSocket {
  static latest: MockWebSocket | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onopen: (() => void) | null = null;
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

  it("loads earlier messages above without losing the place (#241 lot 3)", async () => {
    Element.prototype.scrollIntoView = () => {};
    vi.stubGlobal("WebSocket", MockWebSocket);
    const message = (id: string, body: string) => ({
      id,
      kind: "text" as const,
      body,
      userId: "peer",
      userName: "Alice Mentor",
      createdAt: "2026-07-07T10:00:00.000Z",
      type: "message" as const,
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("before=m-3")) {
        return new Response(
          JSON.stringify({
            items: [message("m-1", "Le tout premier"), message("m-2", "Le deuxième")],
            pagination: { page: 1, limit: 50, total: 4 },
            hasOlder: false,
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    renderWithI18n(
      <ChatThread
        conversationId="conv-1"
        initialMessages={[message("m-3", "Troisième"), message("m-4", "Quatrième")]}
        currentUser={{ userId: "me", displayName: "Bob Dev" }}
        locale="fr"
        peerDisplayName="Alice Mentor"
        hasOlder
      />,
    );
    fireEvent.click(screen.getByTestId("chat-load-older"));
    expect(await screen.findByText("Le tout premier")).toBeTruthy();
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes("/api/conversations/conv-1/messages?before=m-3&limit=50"))).toBe(true);
    const bodies = screen.getAllByTestId("chat-message").map((row) => row.textContent ?? "");
    expect(bodies[0]).toContain("Le tout premier");
    expect(bodies[3]).toContain("Quatrième");
    expect(screen.queryByTestId("chat-load-older")).toBeNull();
  });

  describe("when the socket opens", () => {
    const message = (id: string, minute: number, userId = "peer"): ChatMessage => ({
      id,
      kind: "text" as const,
      body: `Message ${id}`,
      userId,
      userName: userId === "me" ? "Bob Dev" : "Alice Mentor",
      createdAt: `2026-07-07T10:${String(minute).padStart(2, "0")}:00.000Z`,
      type: "message" as const,
    });
    const socketEvent = (event: unknown) =>
      MockWebSocket.latest!.onmessage!({ data: JSON.stringify(event) });

    /** Renders `shown`, then opens the socket with `latest` as the API's latest page. */
    async function openThread(
      shown: ChatMessage[],
      latest: ChatMessage[],
      beforeLatest?: () => void,
      peerLastReadAt?: string,
    ) {
      const scroll = vi.fn();
      Element.prototype.scrollIntoView = scroll;
      vi.stubGlobal("WebSocket", MockWebSocket);
      const requests: string[] = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = String(input);
          requests.push(`${init?.method ?? "GET"} ${url}`);
          if (url.endsWith("/ws-token")) return Response.json({ token: "tok", expiresIn: 60 });
          if (url.endsWith("/messages")) {
            beforeLatest?.();
            return Response.json({ items: latest, peerLastReadAt });
          }
          return Response.json({ ok: true });
        }),
      );
      renderWithI18n(
        <ChatThread
          conversationId="conv-1"
          initialMessages={shown}
          currentUser={{ userId: "me", displayName: "Bob Dev" }}
          locale="fr"
          peerDisplayName="Alice Mentor"
        />,
      );
      await waitFor(() => expect(MockWebSocket.latest?.onopen).toBeTypeOf("function"));
      scroll.mockClear();
      MockWebSocket.latest!.onopen!();
      await waitFor(() =>
        expect(requests).toContain("GET /api/conversations/conv-1/messages"),
      );
      await new Promise((resolve) => setTimeout(resolve, 20));
      return {
        scrolls: scroll.mock.calls.length,
        rows: screen.getAllByTestId("chat-message").map((row) => row.textContent ?? ""),
        reads: requests.filter((r) => r === "PATCH /api/conversations/conv-1/read").length,
        bodies: screen
          .getAllByTestId("chat-message")
          .map((row) => /Message m-\d/.exec(row.textContent ?? "")?.[0]),
      };
    }

    it("adds the messages it missed, before those the socket already brought", async () => {
      const { bodies, reads } = await openThread(
        [message("m-1", 1)],
        [message("m-1", 1), message("m-2", 2)],
        () => socketEvent(message("m-3", 3, "me")),
      );
      expect(bodies).toEqual(["Message m-1", "Message m-2", "Message m-3"]);
      // Once on arrival, once for the message that came after it.
      expect(reads).toBe(2);
    });

    it("updates what changed on screen, and only that", async () => {
      const { rows, reads } = await openThread(
        [message("m-0", 0), message("m-1", 1), message("m-2", 2), message("m-3", 3, "me")],
        [
          { ...message("m-1", 1), body: "Corrected", editedAt: "2026-07-07T10:05:00.000Z" },
          { ...message("m-2", 2), body: undefined, deletedAt: "2026-07-07T10:05:00.000Z" },
          { ...message("m-3", 3, "me"), reactions: [{ emoji: "👍", count: 1, mine: false }] },
        ],
        undefined,
        "2026-07-07T10:06:00.000Z",
      );
      expect(rows).toHaveLength(4);
      // Older than the latest page: untouched.
      expect(rows[0]).toContain("Message m-0");
      expect(rows[1]).toContain("Corrected");
      expect(rows[1]).toContain("modifié");
      expect(rows[2]).toContain("Message supprimé");
      expect(rows[2]).not.toContain("Message m-2");
      expect(rows[3]).toContain("👍");
      expect(screen.getByTestId("chat-message-seen")).toBeTruthy();
      expect(reads).toBe(1);
    });

    it("updates a quote on screen whose message was deleted", async () => {
      const reply = (deleted: boolean): ChatMessage => ({
        ...message("m-2", 2),
        replyTo: {
          id: "m-1",
          userId: "peer",
          userName: "Alice Mentor",
          kind: "text",
          deleted,
          ...(deleted ? {} : { excerpt: "Quoted text" }),
        },
      });
      // The quoted message itself is not on screen.
      const { rows } = await openThread([reply(false)], [reply(true)]);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toContain("Message supprimé");
      expect(rows[0]).not.toContain("Quoted text");
    });

    it("keeps what the socket changed while an older response was on its way", async () => {
      const { rows } = await openThread(
        [message("m-1", 1), message("m-2", 2), message("m-3", 3, "me")],
        [
          { ...message("m-1", 1), body: "First edit", editedAt: "2026-07-07T10:05:00.000Z" },
          message("m-2", 2),
          message("m-3", 3, "me"),
        ],
        () => {
          const conversationId = "conv-1";
          socketEvent({
            type: "message.updated",
            conversationId,
            item: { id: "m-1", body: "Second edit", editedAt: "2026-07-07T10:06:00.000Z" },
          });
          socketEvent({
            type: "message.deleted",
            conversationId,
            messageId: "m-2",
            deletedAt: "2026-07-07T10:06:00.000Z",
          });
          socketEvent({
            type: "message.reactions",
            conversationId,
            messageId: "m-3",
            userId: "peer",
            emoji: "👍",
            added: true,
            counts: [{ emoji: "👍", count: 1 }],
          });
          socketEvent({
            type: "conversation.read",
            conversationId,
            userId: "peer",
            lastReadAt: "2026-07-07T10:06:00.000Z",
          });
        },
        "2026-07-07T10:02:00.000Z",
      );
      expect(rows[0]).toContain("Second edit");
      expect(rows[1]).toContain("Message supprimé");
      expect(rows[2]).toContain("👍");
      expect(screen.getByTestId("chat-message-seen")).toBeTruthy();
    });

    it("does not scroll when nothing changed, even with new media links", async () => {
      const photo = (url: string): ChatMessage => ({
        ...message("m-2", 2),
        kind: "image",
        reactions: [],
        attachment: { url, mimeType: "image/png", sizeBytes: 5 },
      });
      const { scrolls, rows } = await openThread(
        [message("m-1", 1), photo("/uploads/a.png?signature=1")],
        [{ ...message("m-1", 1), reactions: [] }, photo("/uploads/a.png?signature=2")],
      );
      expect(rows).toHaveLength(2);
      expect(scrolls).toBe(0);
    });

    it("leaves a search window as it is when nothing newer was sent", async () => {
      const { bodies, reads } = await openThread(
        [message("m-3", 3), message("m-4", 4)],
        [message("m-1", 1), message("m-2", 2), message("m-3", 3), message("m-4", 4)],
      );
      expect(bodies).toEqual(["Message m-3", "Message m-4"]);
      expect(reads).toBe(1);
    });
  });

  describe("when the page is refreshed", () => {
    const text = (id: string, minute: number, more: Partial<ChatMessage> = {}): ChatMessage => ({
      id,
      kind: "text",
      body: `Message ${id}`,
      userId: "peer",
      userName: "Alice Mentor",
      createdAt: `2026-07-07T10:0${minute}:00.000Z`,
      type: "message",
      ...more,
    });
    const rows = () => screen.queryAllByTestId("chat-message").map((row) => row.textContent ?? "");
    const event = (data: object) =>
      act(() => MockWebSocket.latest!.onmessage!({ data: JSON.stringify(data) }));

    async function openThread(shown: ChatMessage[]) {
      Element.prototype.scrollIntoView = () => {};
      vi.stubGlobal("WebSocket", MockWebSocket);
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL) =>
          String(input).includes("/ws-token")
            ? Response.json({ token: "tok", expiresIn: 60 })
            : Response.json({ ok: true }),
        ),
      );
      const thread = (messages: ChatMessage[], focusMessageId?: string) => (
        <ChatThread
          conversationId="conv-1"
          initialMessages={messages}
          currentUser={{ userId: "me", displayName: "Bob Dev" }}
          locale="fr"
          peerDisplayName="Alice Mentor"
          focusMessageId={focusMessageId}
        />
      );
      const { rerender } = renderWithI18n(thread(shown));
      await waitFor(() => expect(MockWebSocket.latest?.onmessage).toBeTypeOf("function"));
      return (messages: ChatMessage[], focusMessageId?: string) =>
        rerender(thread(messages, focusMessageId));
    }

    it("keeps what came by socket after the server read the page", async () => {
      const refresh = await openThread([text("m-1", 1)]);
      event({ ...text("m-2", 2), userId: "me" });
      event({
        type: "message.updated",
        conversationId: "conv-1",
        item: { id: "m-1", body: "Corrected", editedAt: "2026-07-07T10:03:00.000Z" },
      });

      refresh([text("m-1", 1)]);
      expect(rows()).toHaveLength(2);
      expect(rows()[0]).toContain("Corrected");
      expect(rows()[1]).toContain("Message m-2");
    });

    it("adds the messages that only the server had", async () => {
      const refresh = await openThread([text("m-1", 1)]);
      event(text("m-3", 3));
      refresh([text("m-1", 1), text("m-2", 2)]);
      expect(rows().map((row) => /Message m-\d/.exec(row)?.[0])).toEqual([
        "Message m-1",
        "Message m-2",
        "Message m-3",
      ]);
    });

    it("replaces the messages when it opens on a search hit", async () => {
      const refresh = await openThread([text("m-8", 8), text("m-9", 9)]);
      refresh([text("m-1", 1), text("m-2", 2)], "m-1");
      expect(rows().map((row) => /Message m-\d/.exec(row)?.[0])).toEqual([
        "Message m-1",
        "Message m-2",
      ]);
    });
  });

  it("keeps a search window apart from live messages and points to the latest (#241 lot 3)", async () => {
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
        initialMessages={[]}
        currentUser={{ userId: "me", displayName: "Bob Dev" }}
        locale="fr"
        peerDisplayName="Alice Mentor"
        hasNewer
      />,
    );
    expect(screen.getByTestId("chat-go-latest").getAttribute("href")).toBe("/messages/conv-1");
    await waitFor(() => {
      expect(MockWebSocket.latest?.onmessage).toBeTypeOf("function");
    });
    MockWebSocket.latest!.onmessage?.({
      data: JSON.stringify({
        type: "message",
        id: "live-1",
        kind: "text",
        body: "Arrivé pendant la lecture",
        userId: "peer",
        userName: "Alice Mentor",
        createdAt: "2026-07-07T11:00:00.000Z",
      }),
    });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText("Arrivé pendant la lecture")).toBeNull();
  });
});
