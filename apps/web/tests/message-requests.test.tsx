import type { ChatMessage, ConversationInboxItem } from "@allaboard/types";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { cookies } from "next/headers";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PATCH as requestPatch } from "@/app/api/conversations/[id]/request/route";
import { GET as conversationsGet } from "@/app/api/conversations/route";
import { ChatThread } from "@/components/features/chat-thread";
import { MessagesInbox } from "@/components/features/messages-inbox";
import { parseMessagesListResponse } from "@/lib/api-server";
import { renderWithI18n } from "./i18n-test-utils";

const push = vi.fn();
const refresh = vi.fn();

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ push, refresh }),
  Link: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/api-server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-server")>();
  return { ...actual, getApiBaseUrl: () => "http://api.test:4000" };
});

/** Docs/product/connections.md, slice 1. */

class FakeSocket {
  static latest: FakeSocket | null = null;
  static OPEN = 1;
  readyState = 1;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(public url: string) {
    if (url.includes("/conversations/")) FakeSocket.latest = this;
  }
  send() {}
  close() {}
}

type Route = (init?: RequestInit) => Response;
let routes: Record<string, Route>;
const calls: Array<{ url: string; method: string; body?: string }> = [];

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {};
  routes = {};
  calls.length = 0;
  FakeSocket.latest = null;
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push({ url, method, body: init?.body as string | undefined });
      const route = routes[`${method} ${url}`];
      if (route) return route(init);
      if (url.includes("ws-token")) return Response.json({ token: "t", expiresIn: 60 });
      return Response.json({ ok: true });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function text(id: string, userId: string, body: string): ChatMessage {
  return {
    id,
    kind: "text",
    body,
    userId,
    userName: userId === "me" ? "Bob Dev" : "Alice Mentor",
    createdAt: "2026-12-29T10:00:00.000Z",
    type: "message",
  };
}

function item(id: string, more: Partial<ConversationInboxItem> = {}): ConversationInboxItem {
  return {
    id,
    updatedAt: "2026-12-29T10:00:00.000Z",
    otherParticipant: { id: `peer-${id}`, displayName: `Peer ${id}` },
    lastMessage: text(`m-${id}`, `peer-${id}`, `Bonjour de ${id}`),
    unreadCount: 0,
    ...more,
  };
}

const answered = {
  kind: "help",
  id: "q1",
  title: "Requêtes N+1",
  answeredBy: "them",
} as const;

describe("MessagesInbox requests", () => {
  const requestsTab = () => screen.getByTestId("messages-tab-requests");
  // Radix tabs answer to the mouse button going down.
  const openTab = (tab: HTMLElement) => fireEvent.mouseDown(tab, { button: 0 });
  const names = () =>
    screen.getAllByTestId("messages-inbox-item").map((row) => row.getAttribute("href"));

  it("keeps requests out of the conversations, with a count and the reason", () => {
    renderWithI18n(
      <MessagesInbox
        locale="fr"
        selectedId={null}
        items={[item("known"), item("stranger", { requestState: "pending", context: answered })]}
      />,
    );
    expect(names()).toEqual(["/messages/known"]);
    expect(within(requestsTab()).getByLabelText("1 demande en attente").textContent).toBe("1");

    openTab(requestsTab());
    expect(names()).toEqual(["/messages/stranger"]);
    expect(screen.getByText("A répondu à votre question « Requêtes N+1 »")).toBeTruthy();
  });

  it("opens on the tab of the open conversation", () => {
    renderWithI18n(
      <MessagesInbox
        locale="fr"
        selectedId="stranger"
        items={[item("known"), item("stranger", { requestState: "pending" })]}
      />,
    );
    expect(requestsTab().getAttribute("data-state")).toBe("active");
    expect(names()).toEqual(["/messages/stranger"]);
  });

  it("explains an empty tab, and loads the ignored requests when asked", async () => {
    routes["GET /api/conversations?requests=ignored"] = () =>
      Response.json({ items: [item("ignored", { requestState: "ignored" })] });
    renderWithI18n(<MessagesInbox locale="fr" selectedId={null} items={[item("known")]} />);
    expect(screen.queryByTestId("messages-requests-count")).toBeNull();
    openTab(requestsTab());
    expect(screen.getByText(/^Aucune demande\./)).toBeTruthy();
    expect(calls.some(({ url }) => url.includes("requests=ignored"))).toBe(false);

    fireEvent.click(screen.getByTestId("messages-ignored-toggle"));
    await waitFor(() => expect(names()).toEqual(["/messages/ignored"]));
  });

  it("shows an ignored request that is open", async () => {
    routes["GET /api/conversations?requests=ignored"] = () =>
      Response.json({ items: [item("ignored", { requestState: "ignored" })] });
    renderWithI18n(
      <MessagesInbox locale="fr" selectedId="ignored" selectedState="ignored" items={[]} />,
    );
    await waitFor(() => expect(names()).toEqual(["/messages/ignored"]));
  });
});

describe("ChatThread requests", () => {
  function renderThread(props: Partial<ComponentProps<typeof ChatThread>> = {}) {
    return renderWithI18n(
      <ChatThread
        conversationId="c1"
        initialMessages={[text("m1", "alice", "Bonjour")]}
        currentUser={{ userId: "me", displayName: "Bob Dev" }}
        locale="fr"
        peerDisplayName="Alice Mentor"
        peerId="alice"
        {...props}
      />,
    );
  }
  const received = { requestState: "pending", requestContext: answered } as const;
  const panel = () => screen.queryByTestId("chat-request-panel");

  it("shows the recipient why, and lets them accept", async () => {
    routes["PATCH /api/conversations/c1/request"] = () => Response.json({ requestState: "accepted" });
    renderThread(received);
    expect(panel()!.textContent).toContain("Alice Mentor souhaite vous écrire");
    expect(panel()!.textContent).toContain("A répondu à votre question « Requêtes N+1 »");
    // They can also reply at once.
    expect(screen.getByTestId("chat-message-input")).toBeTruthy();

    fireEvent.click(screen.getByTestId("chat-request-accept"));
    await waitFor(() => expect(panel()).toBeNull());
    expect(calls.some(({ url, body }) => url.endsWith("/request") && body === '{"status":"accepted"}')).toBe(true);
    expect(refresh).toHaveBeenCalled();
  });

  it("leaves the thread when the request is ignored", async () => {
    routes["PATCH /api/conversations/c1/request"] = () => Response.json({ requestState: "ignored" });
    renderThread(received);
    fireEvent.click(screen.getByTestId("chat-request-ignore"));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/messages"));
  });

  it("offers an ignored request again, without a second Ignore", () => {
    renderThread({ requestState: "ignored" });
    expect(panel()!.textContent).toContain("Vous avez ignoré cette demande.");
    expect(screen.queryByTestId("chat-request-ignore")).toBeNull();
  });

  it("accepts by replying", async () => {
    routes["POST /api/conversations/c1/messages"] = () =>
      Response.json({ item: text("m2", "me", "Salut") }, { status: 201 });
    renderThread(received);
    fireEvent.change(screen.getByTestId("chat-message-input"), { target: { value: "Salut" } });
    fireEvent.click(screen.getByTestId("chat-send-button"));
    await waitFor(() => expect(panel()).toBeNull());
  });

  it("gives a stranger one text message, then makes them wait for the answer", async () => {
    routes["POST /api/conversations/c1/messages"] = () =>
      Response.json({ item: text("m2", "me", "Bonjour") }, { status: 201 });
    renderThread({ initialMessages: [], nextMessageIsRequest: true });
    expect(screen.getByTestId("chat-request-note").textContent).toContain("comme une demande");
    expect(screen.queryByTestId("chat-record-microphone")).toBeNull();
    expect(screen.queryByTestId("chat-attach-input")).toBeNull();

    fireEvent.change(screen.getByTestId("chat-message-input"), { target: { value: "Bonjour" } });
    fireEvent.click(screen.getByTestId("chat-send-button"));
    const waiting = await screen.findByTestId("chat-request-waiting");
    expect(waiting.textContent).toContain("En attente d’une réponse de Alice Mentor");
    expect(screen.queryByTestId("chat-message-input")).toBeNull();

    await waitFor(() => expect(FakeSocket.latest?.onmessage).toBeTypeOf("function"));
    act(() =>
      FakeSocket.latest!.onmessage!({
        data: '{"type":"conversation.request_accepted","conversationId":"c1"}',
      }),
    );
    expect(screen.getByTestId("chat-message-input")).toBeTruthy();
    expect(screen.getByTestId("chat-record-microphone")).toBeTruthy();
    expect(refresh).toHaveBeenCalled();
  });

  it("does not call waiting a block", () => {
    renderThread({
      initialMessages: [text("m1", "me", "Bonjour")],
      canSend: false,
      sendBlocker: "request_pending",
    });
    expect(screen.getByTestId("chat-request-waiting")).toBeTruthy();
    expect(screen.queryByTestId("chat-blocked-notice")).toBeNull();
  });

  it("learns on connection that the request was accepted meanwhile", async () => {
    const mine = text("m1", "me", "Bonjour");
    routes["GET /api/conversations/c1/messages"] = () =>
      Response.json({
        items: [mine],
        pagination: { page: 1, limit: 50, total: 1 },
        canSend: true,
        requestState: "accepted",
      });
    renderThread({ initialMessages: [mine], canSend: false, sendBlocker: "request_pending" });
    await waitFor(() => expect(FakeSocket.latest?.onopen).toBeTypeOf("function"));
    act(() => FakeSocket.latest!.onopen!());
    await waitFor(() => expect(screen.getByTestId("chat-message-input")).toBeTruthy());
  });

  it("still shows the block when both apply", () => {
    renderThread({ requestState: "ignored", canSend: false, blockedByMe: true, sendBlocker: "blocked" });
    expect(screen.getByTestId("chat-blocked-notice")).toBeTruthy();
    expect(panel()).toBeNull();
  });
});

describe("request routes and parsing", () => {
  it("relays the answer and the ignored list", async () => {
    vi.mocked(cookies).mockResolvedValue({
      get: () => ({ value: "jwt" }),
    } as unknown as Awaited<ReturnType<typeof cookies>>);
    routes["PATCH http://api.test:4000/conversations/c%201/request"] = () =>
      Response.json({ error: "request_not_pending" }, { status: 409 });
    const res = await requestPatch(
      new Request("http://localhost/x", { method: "PATCH", body: '{"status":"ignored"}' }),
      { params: Promise.resolve({ id: "c 1" }) },
    );
    expect(res.status).toBe(409);
    expect(calls.at(-1)!.body).toBe('{"status":"ignored"}');

    routes["GET http://api.test:4000/conversations?requests=ignored"] = () => Response.json({ items: [] });
    const list = await conversationsGet(new Request("http://localhost/api/conversations?requests=ignored"));
    expect(await list.json()).toEqual({ items: [] });
  });

  it("keeps the request fields of a thread, and drops a malformed context", () => {
    const page = { items: [], pagination: { page: 1, limit: 50, total: 0 }, canSend: false };
    expect(
      parseMessagesListResponse({
        ...page,
        requestState: "pending",
        sendBlocker: "request_pending",
        nextMessageIsRequest: true,
        context: answered,
      }),
    ).toMatchObject({
      requestState: "pending",
      sendBlocker: "request_pending",
      nextMessageIsRequest: true,
      context: answered,
    });
    const odd = parseMessagesListResponse({
      ...page,
      requestState: "other",
      context: { kind: "help", id: "q1", title: "x" },
    });
    expect(odd).not.toHaveProperty("requestState");
    expect(odd).not.toHaveProperty("context");
  });
});
