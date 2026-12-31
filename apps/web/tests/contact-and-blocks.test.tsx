import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { UserContactResponse } from "@allaboard/types";
import { BlockedMembersPanel } from "@/components/features/blocked-members-panel";
import { ChatThread } from "@/components/features/chat-thread";
import { MemberContactNotice, MemberMenu } from "@/components/features/member-contact";
import { PrivacyForm } from "@/components/features/privacy-form";
import { parseAuthMeResponse, parseMessagesListResponse } from "@/lib/api-server";
import { renderWithI18n } from "./i18n-test-utils";

const refresh = vi.fn();

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh }),
  Link: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

/** Docs/product/connections.md, slice 2. */

class SilentSocket {
  static OPEN = 1;
  send() {}
  close() {}
}

let answers: Record<string, () => Response>;
let calls: Array<{ url: string; method: string; body?: unknown }>;
const confirm = vi.fn<() => boolean>();

beforeAll(() => {
  // Radix Checkbox measures itself.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {};
  answers = {};
  calls = [];
  confirm.mockReturnValue(true);
  vi.stubGlobal("confirm", confirm);
  vi.stubGlobal("WebSocket", SilentSocket);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push({ url, method, ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}) });
      return answers[`${method} ${url}`]?.() ?? Response.json({ ok: true });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function show(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return renderWithI18n(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const member = { id: "u1", name: "Alice Martin" };

describe("menu of a profile", () => {
  function openMenu({ blockedByMe, reportConversationId }: UserContactResponse) {
    show(
      <MemberMenu
        prominent
        member={member}
        blockedByMe={blockedByMe}
        reportConversationId={reportConversationId}
      />,
    );
    // Radix menus open from the keyboard in jsdom.
    fireEvent.keyDown(screen.getByRole("button", { name: "Autres actions" }), { key: "Enter" });
  }

  it("blocks after a confirmation, without any conversation", async () => {
    openMenu({ blockedByMe: false });
    // Nothing to report yet.
    expect(screen.queryByTestId("chat-report-person")).toBeNull();
    fireEvent.click(screen.getByText("Bloquer Alice Martin"));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Bloquer Alice Martin ?"));
    expect(calls).toEqual([{ url: "/api/users/u1/block", method: "POST" }]);
  });

  it("does nothing when the confirmation is refused", () => {
    confirm.mockReturnValue(false);
    openMenu({ blockedByMe: false });
    fireEvent.click(screen.getByText("Bloquer Alice Martin"));
    expect(calls).toEqual([]);
  });

  it("reports the person in the conversation they wrote in, and blocks them too", async () => {
    answers["POST /api/conversations/c1/reports"] = () =>
      Response.json({ item: { id: "r1", status: "open", createdAt: "" }, blocked: true });
    openMenu({ blockedByMe: false, reportConversationId: "c1" });
    fireEvent.click(screen.getByText("Signaler Alice Martin"));
    // No message goes with this report: the dialog must not say so.
    expect(screen.getByText(/verra votre motif et vos précisions/)).toBeTruthy();
    fireEvent.click(screen.getByTestId("chat-report-reason-spam"));
    fireEvent.click(screen.getByTestId("chat-report-block"));
    fireEvent.click(screen.getByTestId("chat-report-submit"));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(calls).toEqual([
      {
        url: "/api/conversations/c1/reports",
        method: "POST",
        body: { reason: "spam", block: true },
      },
    ]);
    expect(screen.queryByTestId("chat-report-dialog")).toBeNull();
  });

  it("offers to unblock someone the viewer blocked", async () => {
    openMenu({ blockedByMe: true, contactBlocker: "blocked" });
    fireEvent.click(screen.getByText("Débloquer Alice Martin"));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(calls).toEqual([{ url: "/api/users/u1/block", method: "DELETE" }]);
  });
});

describe("why a profile has no button to write", () => {
  const notice = (contact: UserContactResponse) => {
    show(<MemberContactNotice member={member} contact={contact} />);
    return screen.queryByTestId("member-contact-notice")?.textContent ?? null;
  };

  it("says nothing when the viewer can write", () => {
    expect(notice({ blockedByMe: false })).toBeNull();
  });

  it("names the setting of the member", () => {
    expect(notice({ blockedByMe: false, contactBlocker: "contact_not_allowed" })).toBe(
      "Alice Martin n’accepte que les messages de personnes déjà rencontrées sur All-Aboard.",
    );
  });

  it("does not tell the blocked person about the block", () => {
    const text = notice({ blockedByMe: false, contactBlocker: "blocked" });
    expect(text).toBe("Vous ne pouvez pas écrire à Alice Martin.");
    expect(screen.queryByTestId("member-unblock")).toBeNull();
  });

  it("lets the blocker undo it", async () => {
    expect(notice({ blockedByMe: true, contactBlocker: "blocked" })).toContain("Vous avez bloqué");
    fireEvent.click(screen.getByTestId("member-unblock"));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(calls).toEqual([{ url: "/api/users/u1/block", method: "DELETE" }]);
  });
});

describe("who can contact me first", () => {
  const save = () => screen.getByRole<HTMLButtonElement>("button", { name: "Enregistrer mes choix" });

  it("saves a new choice only", async () => {
    show(<PrivacyForm initial={{ contactPolicy: "everyone" }} />);
    expect(screen.getByLabelText<HTMLInputElement>("Tout le monde").checked).toBe(true);
    expect(save().disabled).toBe(true);

    fireEvent.click(screen.getByLabelText("Personne"));
    fireEvent.click(save());
    expect(await screen.findByText("Choix enregistrés.")).toBeTruthy();
    expect(calls).toEqual([
      { url: "/api/users/me", method: "PATCH", body: { contactPolicy: "nobody" } },
    ]);
    expect(save().disabled).toBe(true);

    // Another choice is not saved yet.
    fireEvent.click(screen.getByLabelText(/quelque chose en commun/));
    expect(screen.queryByText("Choix enregistrés.")).toBeNull();
    expect(save().disabled).toBe(false);
  });

  it("keeps the choice to send again when saving fails", async () => {
    answers["PATCH /api/users/me"] = () => new Response("{}", { status: 503 });
    show(<PrivacyForm initial={{ contactPolicy: "everyone" }} />);
    fireEvent.click(screen.getByLabelText("Personne"));
    fireEvent.click(save());
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>("Personne").checked).toBe(true);
    expect(save().disabled).toBe(false);
  });

  it("saves who sees the crew with it, once the API knows that setting", async () => {
    show(<PrivacyForm initial={{ contactPolicy: "nobody" }} />);
    expect(screen.queryByText("Qui voit mon équipage")).toBeNull();
    cleanup();

    show(<PrivacyForm initial={{ contactPolicy: "nobody", connectionsVisibility: "only_me" }} />);
    expect(screen.getByLabelText<HTMLInputElement>("Moi uniquement").checked).toBe(true);
    fireEvent.click(screen.getByLabelText("Mon équipage"));
    // The other question keeps its answer.
    expect(screen.getByLabelText<HTMLInputElement>("Personne").checked).toBe(true);
    fireEvent.click(save());
    expect(await screen.findByText("Choix enregistrés.")).toBeTruthy();
    expect(calls).toEqual([
      {
        url: "/api/users/me",
        method: "PATCH",
        body: { contactPolicy: "nobody", connectionsVisibility: "connections" },
      },
    ]);
  });

  it("saves whether others find the member, and leaves the question open until they choose", async () => {
    show(<PrivacyForm initial={{ contactPolicy: "nobody", searchable: null }} />);
    const search = () => screen.getByLabelText<HTMLInputElement>("Apparaître dans la recherche de membres");
    expect(search().checked).toBe(false);
    expect(save().disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Tout le monde"));
    fireEvent.click(save());
    await screen.findByText("Choix enregistrés.");
    // Saving something else is not an answer.
    expect(calls.at(-1)?.body).toEqual({ contactPolicy: "everyone" });
    expect(refresh).not.toHaveBeenCalled();

    fireEvent.click(search());
    fireEvent.click(save());
    await screen.findByText("Choix enregistrés.");
    expect(calls.at(-1)?.body).toEqual({ contactPolicy: "everyone", searchable: true });
    // The question above the page goes away.
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("follows the answer given above the page", () => {
    const form = (searchable: boolean | null) => (
      <QueryClientProvider client={new QueryClient()}>
        <PrivacyForm initial={{ contactPolicy: "nobody", searchable }} />
      </QueryClientProvider>
    );
    const { rerender } = renderWithI18n(form(null));
    fireEvent.click(screen.getByLabelText("Tout le monde"));
    rerender(form(true));
    expect(screen.getByTestId<HTMLInputElement>("searchable").checked).toBe(true);
    // The other question keeps its new answer, still to save.
    expect(screen.getByLabelText<HTMLInputElement>("Tout le monde").checked).toBe(true);
    expect(save().disabled).toBe(false);
  });

  it("reads the setting from the API, and nothing it does not know", () => {
    const me = { userId: "u1", role: "student" };
    expect(parseAuthMeResponse({ ...me, contactPolicy: "nobody" }).contactPolicy).toBe("nobody");
    expect(parseAuthMeResponse({ ...me, contactPolicy: "friends" })).not.toHaveProperty("contactPolicy");
    expect(parseAuthMeResponse(me)).not.toHaveProperty("contactPolicy");
    const crew = (connectionsVisibility: string) =>
      parseAuthMeResponse({ ...me, connectionsVisibility }).connectionsVisibility;
    expect(crew("connections")).toBe("connections");
    expect(crew("everyone")).toBeUndefined();
    expect(parseAuthMeResponse({ ...me, searchable: null }).searchable).toBeNull();
    expect(parseAuthMeResponse({ ...me, searchable: false }).searchable).toBe(false);
    expect(parseAuthMeResponse(me)).not.toHaveProperty("searchable");
  });
});

describe("blocked members", () => {
  it("lists them with a way to unblock each", async () => {
    show(
      <BlockedMembersPanel
        locale="fr"
        members={[
          { id: "u1", displayName: "Alice Martin", blockedAt: "2026-12-12T10:00:00.000Z" },
          { id: "u2", displayName: "Bob Dev", blockedAt: "2026-12-01T10:00:00.000Z" },
        ]}
      />,
    );
    const rows = screen.getAllByTestId("blocked-member");
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining("Depuis le 12 déc. 2026"),
      expect.stringContaining("Depuis le 1 déc. 2026"),
    ]);
    expect(screen.getByRole("link", { name: "Bob Dev" }).getAttribute("href")).toBe("/users/u2");
    fireEvent.click(screen.getByRole("button", { name: "Débloquer Bob Dev" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(calls).toEqual([{ url: "/api/users/u2/block", method: "DELETE" }]);
  });

  it("says where to block someone when the list is empty", () => {
    show(<BlockedMembersPanel locale="fr" members={[]} />);
    expect(screen.getByTestId("blocked-members").textContent).toContain("Vous n’avez bloqué personne");
  });
});

describe("a conversation the setting refuses", () => {
  const thread = (props: Partial<React.ComponentProps<typeof ChatThread>>) =>
    show(
      <ChatThread
        conversationId="c1"
        initialMessages={[]}
        currentUser={{ userId: "me", displayName: "Bob Dev" }}
        locale="fr"
        peerDisplayName="Alice Martin"
        peerId="u1"
        {...props}
      />,
    );

  it("explains it in place of the composer", () => {
    const { sendBlocker, canSend } = parseMessagesListResponse({
      items: [],
      pagination: { page: 1, limit: 20, total: 0 },
      canSend: false,
      sendBlocker: "contact_not_allowed",
    });
    thread({ sendBlocker, canSend });
    expect(screen.getByTestId("chat-contact-refused").textContent).toContain("Alice Martin");
    expect(screen.queryByTestId("chat-message-input")).toBeNull();
    // Not a block.
    expect(screen.queryByTestId("chat-blocked-notice")).toBeNull();
  });

  it("replaces the composer when the setting changed before the first message", async () => {
    answers["POST /api/conversations/c1/messages"] = () =>
      Response.json({ error: "contact_not_allowed" }, { status: 403 });
    thread({ nextMessageIsRequest: true });
    fireEvent.change(screen.getByTestId("chat-message-input"), { target: { value: "Bonjour" } });
    fireEvent.click(screen.getByTestId("chat-send-button"));
    expect(await screen.findByTestId("chat-contact-refused")).toBeTruthy();
    expect(screen.queryByTestId("chat-message")).toBeNull();
  });
});
