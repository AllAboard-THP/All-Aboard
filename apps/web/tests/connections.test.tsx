import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { cookies } from "next/headers";
import type { ReactElement } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  AdminChatReport,
  HelpRequestDetailResponse,
  MyConnectionsResponse,
  UserConnectionResponse,
} from "@allaboard/types";
import { POST as seenPost } from "@/app/api/me/connections/seen/route";
import { POST as reportPost } from "@/app/api/users/[id]/connection/reports/route";
import {
  DELETE as connectionDelete,
  GET as connectionGet,
  PATCH as connectionPatch,
  POST as connectionPost,
} from "@/app/api/users/[id]/connection/route";
import { AdminChatReportsContent } from "@/components/features/admin-chat-reports-content";
import { CrewContent } from "@/components/features/crew-content";
import { HelpRequestDetailClient } from "@/components/features/help-request-detail-client";
import { MemberConnection } from "@/components/features/member-connection";
import { MemberMenu } from "@/components/features/member-contact";
import { UserCrewCard } from "@/components/features/user-crew-card";
import { parseAdminChatReportsResponse } from "@/lib/api-server";
import { crewHref, parseCrewSearchParams } from "@/lib/crew-search-params";
import { parsePublicUserSearchParams, publicUserHref } from "@/lib/user-search-params";
import frMessages from "../messages/fr.json";
import { renderWithI18n } from "./i18n-test-utils";

const refresh = vi.fn();
let inboxListener: (() => void) | null = null;

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh }),
  usePathname: () => "/admin/chat-reports",
  Link: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/inbox-channel", () => ({
  subscribeInboxChannel: (listener: () => void) => {
    inboxListener = listener;
    return () => {
      inboxListener = null;
    };
  },
}));
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  return {
    getLocale: async () => "fr",
    getTranslations: async (namespace: string) =>
      createTranslator({ locale: "fr", messages: frMessages, namespace } as never),
  };
});
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/api-server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-server")>();
  return { ...actual, getApiBaseUrl: () => "http://api.test:4000" };
});

/** Docs/product/connections.md, slices 3 and 4. */

let answers: Record<string, () => Response>;
let calls: Array<{ url: string; method: string; body?: unknown }>;
const confirm = vi.fn<(text: string) => boolean>();

beforeAll(() => {
  // Radix Checkbox measures itself.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

beforeEach(() => {
  answers = {};
  calls = [];
  confirm.mockReturnValue(true);
  vi.stubGlobal("confirm", confirm);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push({ url, method, ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}) });
      return answers[`${method} ${url}`]?.() ?? new Response(null, { status: 204 });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const client = () => new QueryClient({ defaultOptions: { mutations: { retry: false } } });
const wrap = (ui: ReactElement, queries = client()) => (
  <QueryClientProvider client={queries}>{ui}</QueryClientProvider>
);

const alice = { id: "u1", name: "Alice Martin" };
const context = { kind: "help", id: "q1", title: "Requêtes N+1", answeredBy: "them" } as const;
const AT = "2026-12-12T10:00:00.000Z";

describe("the profile of a member", () => {
  async function show(connection: Partial<UserConnectionResponse>) {
    const ui = await MemberConnection({
      member: alice,
      connection: { state: "none", canRequest: false, noteRequired: true, ...connection },
    });
    renderWithI18n(wrap(ui ?? <></>));
    return screen.queryByTestId("member-connection");
  }
  const openDialog = () => fireEvent.click(screen.getByText("Ajouter à mon équipage"));
  const sendButton = () => screen.getByTestId<HTMLButtonElement>("connection-request-send");
  const connected = () => Response.json({ state: "connected" });

  it("sends a request without a note to someone the viewer shares something with", async () => {
    answers["POST /api/users/u1/connection"] = () =>
      Response.json({ state: "outgoing" }, { status: 201 });
    const line = await show({ canRequest: true, noteRequired: false, context });
    expect(line?.textContent).toContain("A répondu à votre question « Requêtes N+1 »");
    openDialog();
    expect(screen.getByLabelText("Un mot (facultatif)")).toBeTruthy();
    fireEvent.click(sendButton());
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(calls).toEqual([{ url: "/api/users/u1/connection", method: "POST", body: {} }]);
    expect(screen.queryByTestId("connection-request-dialog")).toBeNull();
  });

  it("asks a stranger to introduce themselves first", async () => {
    await show({ canRequest: true });
    openDialog();
    const note = screen.getByLabelText("Présentez-vous");
    expect(sendButton().disabled).toBe(true);
    fireEvent.change(note, { target: { value: "  trop court        " } });
    expect(sendButton().disabled).toBe(true);
    fireEvent.change(note, { target: { value: " On s’est croisés au hackathon. " } });
    expect(sendButton().disabled).toBe(false);
    fireEvent.click(sendButton());
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.body).toEqual({ note: "On s’est croisés au hackathon." });
  });

  it("keeps the note when the request is refused, and says why", async () => {
    await show({ canRequest: true });
    openDialog();
    fireEvent.change(screen.getByLabelText("Présentez-vous"), {
      target: { value: "On s’est croisés au hackathon." },
    });
    for (const [status, error, text] of [
      [429, "rate_limited", "Vous avez envoyé 20 demandes en 24 heures"],
      [409, "request_too_soon", "Vous ne pouvez pas renvoyer de demande"],
    ] as const) {
      answers["POST /api/users/u1/connection"] = () => Response.json({ error }, { status });
      fireEvent.click(sendButton());
      await waitFor(() => expect(screen.getByRole("alert").textContent).toContain(text));
    }
    expect(screen.getByLabelText<HTMLTextAreaElement>("Présentez-vous").value).toContain("hackathon");
  });

  it("shows a request received with its note, and answers it", async () => {
    answers["PATCH /api/users/u1/connection"] = connected;
    const line = await show({ state: "incoming", at: AT, note: "Du groupe Rails" });
    expect(line?.textContent).toContain("Alice Martin souhaite rejoindre votre équipage.");
    expect(screen.getByTestId("connection-note").textContent).toBe("Du groupe Rails");
    fireEvent.click(screen.getByTestId("connection-accept"));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(calls).toEqual([
      { url: "/api/users/u1/connection", method: "PATCH", body: { status: "accepted" } },
    ]);
  });

  it("can still accept an ignored request, not ignore it again", async () => {
    await show({ state: "incoming", at: AT, ignored: true });
    expect(screen.getByTestId("connection-accept")).toBeTruthy();
    expect(screen.queryByTestId("connection-ignore")).toBeNull();
  });

  it("takes a request back after saying what it costs", async () => {
    const line = await show({ state: "outgoing", at: AT });
    expect(line?.textContent).toContain("Demande envoyée le 12 déc. 2026");
    confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getByTestId("connection-cancel"));
    expect(calls).toEqual([]);
    fireEvent.click(screen.getByTestId("connection-cancel"));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(confirm.mock.lastCall?.[0]).toContain("pendant 30 jours");
    expect(calls).toEqual([{ url: "/api/users/u1/connection", method: "DELETE" }]);
  });

  it("says since when they are connected, and why it is too soon to ask", async () => {
    expect((await show({ state: "connected", at: AT }))?.textContent).toBe(
      "Dans votre équipage depuis le 12 déc. 2026.",
    );
    cleanup();
    const line = await show({ requestBlocker: "request_too_soon" });
    expect(line?.textContent).toContain("Vous avez déjà envoyé une demande");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it.each(["blocked", "contact_not_allowed"] as const)(
    "leaves %s to the line about messages",
    async (requestBlocker) => {
      expect(await show({ requestBlocker })).toBeNull();
    },
  );

  it("leaves the crew, and reports a request, from the menu", async () => {
    answers["POST /api/users/u1/connection/reports"] = () =>
      Response.json({ item: { id: "r1", status: "open", createdAt: AT }, blocked: false });
    const openMenu = () =>
      fireEvent.keyDown(screen.getByRole("button", { name: "Autres actions" }), { key: "Enter" });
    renderWithI18n(wrap(<MemberMenu member={alice} blockedByMe={false} connected />));
    openMenu();
    expect(screen.queryByTestId("chat-report-person")).toBeNull();
    fireEvent.click(screen.getByText("Retirer de mon équipage"));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(confirm.mock.lastCall?.[0]).toContain("Vous quitterez aussi le sien");
    expect(calls).toEqual([{ url: "/api/users/u1/connection", method: "DELETE" }]);

    cleanup();
    renderWithI18n(wrap(<MemberMenu member={alice} blockedByMe={false} hasRequest />));
    openMenu();
    expect(screen.queryByText("Retirer de mon équipage")).toBeNull();
    fireEvent.click(screen.getByTestId("chat-report-person"));
    expect(screen.getByText(/verra cette demande, le mot/)).toBeTruthy();
    fireEvent.click(screen.getByTestId("chat-report-reason-spam"));
    fireEvent.click(screen.getByTestId("chat-report-submit"));
    await waitFor(() => expect(screen.queryByTestId("chat-report-dialog")).toBeNull());
    expect(calls.at(-1)).toEqual({
      url: "/api/users/u1/connection/reports",
      method: "POST",
      body: { reason: "spam" },
    });
  });
});

describe("/crew", () => {
  const list = <T,>(items: T[], hasMore = false) => ({
    items,
    pagination: { page: 1, limit: 24, hasMore },
  });
  const person = (id: string, displayName: string) => ({ id, displayName });
  type Lists = {
    received?: MyConnectionsResponse<"incoming">;
    crew?: MyConnectionsResponse<"accepted">;
    sent?: MyConnectionsResponse<"outgoing">;
  };
  const page = (lists: Lists, pages = { page: 1, received: 1, sent: 1 }) =>
    CrewContent({
      received: list([]),
      crew: list([]),
      sent: list([]),
      pages,
      skills: [{ id: "s1", slug: "react", label: "React", active: true }],
      ...lists,
    });

  it("starts with a way to meet people", async () => {
    renderWithI18n(wrap(await page({})));
    const empty = screen.getByTestId("crew-empty");
    expect(within(empty).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/feed",
      "/help/new",
    ]);
    expect(screen.queryByTestId("crew-list")).toBeNull();
    // Above it, the search for members (member-search.md).
    expect(within(screen.getByRole("search")).getByRole("button", { name: /Filtrer par compétence/ })).toBeTruthy();
    expect(empty.textContent).toContain("Cherchez quelqu’un par son nom ou une compétence.");
    expect(calls).toEqual([]);
  });

  it("shows who asks and why, the crew, then what was sent", async () => {
    renderWithI18n(
      wrap(
        await page({
          received: list([
            { member: person("a", "Alice Martin"), requestedAt: AT, context },
            { member: person("b", "Bob Dev"), requestedAt: AT, note: "Du groupe Rails" },
          ]),
          sent: list([
            { member: person("c", "Carol"), requestedAt: AT, state: "waiting" },
            { member: person("d", "Dave"), requestedAt: AT, state: "expired" },
          ]),
        }),
      ),
    );
    const received = screen.getAllByTestId("crew-received");
    expect(received[0]?.textContent).toContain("A répondu à votre question « Requêtes N+1 »");
    expect(received[1]?.textContent).toContain("Du groupe Rails");
    expect(screen.getByTestId("crew-list").textContent).toContain("Personne pour l’instant.");
    const [waiting, expired] = screen.getAllByTestId("crew-sent");
    expect(waiting?.textContent).toContain("En attente");
    expect(within(waiting!).getByTestId("connection-cancel")).toBeTruthy();
    expect(expired?.textContent).toContain("Sans réponse");
    expect(within(expired!).queryByRole("button")).toBeNull();

    fireEvent.click(within(received[1]!).getByRole("button", { name: "Ignorer la demande de Bob Dev" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(calls).toEqual([
      { url: "/api/users/b/connection", method: "PATCH", body: { status: "ignored" } },
    ]);
  });

  it("marks a new acceptance as seen, and keeps the mark until the page is left", async () => {
    const queries = client();
    const crew = (unseen: boolean) =>
      list([{ member: person("a", "Alice Martin"), since: AT, ...(unseen ? { unseen: true as const } : {}) }]);
    const { rerender } = renderWithI18n(wrap(await page({ crew: crew(true) }), queries));
    expect(screen.getByTestId("crew-unseen").textContent).toBe("Vient d’accepter");
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(calls).toEqual([{ url: "/api/me/connections/seen", method: "POST" }]);

    rerender(wrap(await page({ crew: crew(false) }), queries));
    expect(screen.getByTestId("crew-unseen")).toBeTruthy();
    expect(calls).toHaveLength(1);

    // A request that arrives refreshes the page.
    act(() => inboxListener?.());
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("removes someone after a confirmation, and refreshes even when they had left", async () => {
    answers["DELETE /api/users/a/connection"] = () =>
      Response.json({ error: "connection_not_found" }, { status: 404 });
    renderWithI18n(
      wrap(await page({ crew: list([{ member: person("a", "Alice Martin"), since: AT }]) })),
    );
    fireEvent.click(screen.getByRole("button", { name: "Retirer Alice Martin de mon équipage" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("pages each list on its own", async () => {
    const crew = list([{ member: person("a", "Alice Martin"), since: AT }], true);
    renderWithI18n(wrap(await page({ crew }, { page: 2, received: 3, sent: 1 })));
    const nav = screen.getByRole("navigation", { name: "Pages de l’équipage" });
    expect(within(nav).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/crew?received=3",
      "/crew?page=3&received=3",
    ]);
    // Beyond the last page there is still a way back.
    expect(screen.getByRole("navigation", { name: "Pages des demandes reçues" })).toBeTruthy();
  });

  it("reads page numbers from the address, and ignores the rest", () => {
    const pages = parseCrewSearchParams({ page: "2", received: "-1", sent: ["3", "4"] });
    expect(pages).toEqual({ page: 2, received: 1, sent: 3 });
    expect(crewHref(pages)).toBe("/crew?page=2&sent=3");
    expect(crewHref(parseCrewSearchParams({ page: "abc" }))).toBe("/crew");
  });
});

describe("next to the answers of a help request", () => {
  const detail = (status: "open" | "resolved"): HelpRequestDetailResponse => ({
    item: {
      id: "q1",
      title: "Requêtes N+1",
      authorId: "me",
      authorProfileId: "me",
      createdAt: AT,
      tags: [],
      status,
    },
    responses: [
      {
        id: "r1",
        helpRequestId: "q1",
        body: "Utilise includes.",
        authorId: "u1",
        authorProfileId: "u1",
        authorDisplayName: "Alice Martin",
        createdAt: AT,
      },
    ],
  });
  async function show(
    viewer: string,
    status: "open" | "resolved",
    connection: Partial<UserConnectionResponse> = {},
  ) {
    answers["GET /api/auth/me"] = () => Response.json({ userId: viewer, role: "student" });
    answers["GET /api/users/u1/connection"] = () =>
      Response.json({ state: "none", canRequest: false, noteRequired: false, ...connection });
    renderWithI18n(
      wrap(<HelpRequestDetailClient requestId="q1" initialDetail={detail(status)} />),
    );
    await waitFor(() => expect(calls.some((call) => call.url === "/api/auth/me")).toBe(true));
  }
  const asked = () => calls.filter((call) => call.url === "/api/users/u1/connection");
  const ADD = "Ajouter à mon équipage";

  it("offers the author to add who helped, once it is resolved, without a note", async () => {
    await show("me", "resolved", { canRequest: true, context });
    // Beside the +1.
    expect(await screen.findByText("Donner un +1 à Alice Martin")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: `${ADD} : Alice Martin` }));
    answers["POST /api/users/u1/connection"] = () =>
      Response.json({ state: "outgoing" }, { status: 201 });
    answers["GET /api/users/u1/connection"] = () =>
      Response.json({ state: "outgoing", canRequest: false, noteRequired: false });
    fireEvent.click(screen.getByTestId("connection-request-send"));
    // The state follows, without reloading the page.
    expect(await screen.findByText("Demande d’équipage envoyée")).toBeTruthy();
    expect(screen.queryByText(ADD)).toBeNull();
    expect(asked().filter((call) => call.method === "POST")).toEqual([
      { url: "/api/users/u1/connection", method: "POST", body: {} },
    ]);
  });

  it("does not ask before it is resolved, nor to anyone but its author", async () => {
    await show("me", "open", { canRequest: true });
    expect(await screen.findByText("Donner un +1 à Alice Martin")).toBeTruthy();
    expect(asked()).toEqual([]);
    cleanup();
    await show("someone", "resolved", { canRequest: true });
    expect(screen.queryByText(ADD)).toBeNull();
    expect(asked()).toEqual([]);
  });

  it("says where it stands, or nothing when the viewer cannot ask", async () => {
    await show("me", "resolved", { state: "connected" });
    expect(await screen.findByText("Dans votre équipage")).toBeTruthy();
    cleanup();
    calls = [];
    await show("me", "resolved", { requestBlocker: "contact_not_allowed" });
    await waitFor(() => expect(asked()).toHaveLength(1));
    expect(screen.queryByText(ADD)).toBeNull();
    expect(screen.queryByTestId("helper-connection")).toBeNull();
    // The +1 stays.
    expect(await screen.findByText("Donner un +1 à Alice Martin")).toBeTruthy();
  });

  it("answers the request of the helper on the spot", async () => {
    await show("me", "resolved", { state: "incoming" });
    expect(await screen.findByText("Alice Martin souhaite rejoindre votre équipage.")).toBeTruthy();
    fireEvent.click(screen.getByTestId("connection-accept"));
    await waitFor(() => expect(asked().some((call) => call.method === "PATCH")).toBe(true));
  });
});

describe("the crew of someone else", () => {
  const params = { tab: "posts" as const, page: 1, limit: 10 };
  const crew = (names: string[], page = 1, hasMore = false) => ({
    items: names.map((displayName, index) => ({ id: `c${index}`, displayName })),
    pagination: { page, limit: 24, hasMore },
  });

  it("lists names without any number, and hides when there is nobody to show", async () => {
    const card = await UserCrewCard({ userId: "u1", crew: crew(["Carol", "Dave"]), params });
    renderWithI18n(wrap(card!));
    const list = screen.getByTestId("user-crew");
    expect(screen.getAllByTestId("user-crew-member").map((row) => row.textContent)).toEqual([
      expect.stringContaining("Carol"),
      expect.stringContaining("Dave"),
    ]);
    expect(list.textContent).not.toMatch(/\d/);
    expect(within(list).queryByRole("button")).toBeNull();
    expect(await UserCrewCard({ userId: "u1", crew: crew([]), params })).toBeNull();
  });

  it("turns its pages without losing those of the requests", async () => {
    const here = { tab: "responses" as const, page: 3, limit: 10, crew: 2 };
    const card = await UserCrewCard({ userId: "u1", crew: crew(["Carol"], 2, true), params: here });
    renderWithI18n(wrap(card!));
    const nav = screen.getByRole("navigation", { name: "Pages de l’équipage" });
    expect(within(nav).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/users/u1?tab=responses&page=3",
      "/users/u1?tab=responses&page=3&crew=3",
    ]);
    expect(parsePublicUserSearchParams({ crew: "2" })).toEqual({ ...params, crew: 2 });
    expect(parsePublicUserSearchParams({ crew: "1" })).toEqual(params);
    expect(publicUserHref("u1", { ...params, crew: 2 })).toBe("/users/u1?crew=2");
  });
});

describe("the admin page of reports", () => {
  const user = (id: string) => ({ id, displayName: id, email: `${id}@test.local` });
  const report = (erasedSince: boolean, note?: string): AdminChatReport => ({
    id: "r1",
    reason: "spam",
    status: "open",
    createdAt: AT,
    reporter: user("alice"),
    reportedUser: user("bob"),
    source: "connection_request",
    connectionRequest: { ...(note ? { note } : {}), sentAt: AT, erasedSince },
  });
  const show = async (item: AdminChatReport) => {
    const { items } = parseAdminChatReportsResponse({ items: [item] });
    renderWithI18n(
      wrap(await AdminChatReportsContent({ status: "open", reports: items, error: null })),
    );
    return screen.getByTestId("admin-chat-report-request").textContent;
  };

  it("shows a reported connection request, and erases its note", async () => {
    answers["PATCH /api/admin/chat-reports/r1"] = () => Response.json({ item: report(true) });
    expect(await show(report(false, "Achetez mes cours"))).toContain("Achetez mes cours");
    fireEvent.click(screen.getByText("Résoudre et effacer le mot"));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(calls[0]?.body).toEqual({ status: "resolved", deleteMessage: true });
  });

  it("offers nothing to erase once the note is gone, or when there was none", async () => {
    expect(await show(report(true, "Achetez mes cours"))).toContain("N’est plus dans la demande");
    expect(screen.queryByText("Résoudre et effacer le mot")).toBeNull();
    cleanup();
    expect(await show(report(true))).toContain("Sans mot d’accompagnement.");
  });
});

describe("BFF routes", () => {
  const params = { params: Promise.resolve({ id: "u 1" }) };
  const request = (body?: object) =>
    new Request("http://localhost/x", {
      method: "POST",
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  const session = (token?: string) =>
    vi.mocked(cookies).mockResolvedValue({
      get: () => (token ? { value: token } : undefined),
    } as never);

  it("relay each change to the API, with the session", async () => {
    session("jwt");
    await connectionGet(request(), params);
    await connectionPost(request({ note: "Bonjour" }), params);
    await connectionPatch(request({ status: "accepted" }), params);
    await connectionDelete(request(), params);
    await reportPost(request({ reason: "spam" }), params);
    await seenPost();
    const base = "http://api.test:4000";
    expect(calls).toEqual([
      { url: `${base}/users/u%201/connection`, method: "GET" },
      { url: `${base}/users/u%201/connection`, method: "POST", body: { note: "Bonjour" } },
      { url: `${base}/users/u%201/connection`, method: "PATCH", body: { status: "accepted" } },
      { url: `${base}/users/u%201/connection`, method: "DELETE" },
      { url: `${base}/users/u%201/connection/reports`, method: "POST", body: { reason: "spam" } },
      { url: `${base}/me/connections/seen`, method: "POST" },
    ]);
    session();
    expect((await connectionPost(request({}), params)).status).toBe(401);
    expect(calls).toHaveLength(6);
  });
});
