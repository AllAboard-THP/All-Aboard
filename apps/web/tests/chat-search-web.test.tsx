import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cookies } from "next/headers";

import { GET as searchGet } from "@/app/api/conversations/search/route";
import { MessagesInbox } from "@/components/features/messages-inbox";
import { excerptParts, hitHref, prependOlder } from "@/lib/chat-search-client";
import { renderWithI18n } from "./i18n-test-utils";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/api-server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-server")>();
  return { ...actual, getApiBaseUrl: () => "http://api.test:4000" };
});
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
// The live channel has its own test (messages-inbox.test.tsx); here only search calls fetch.
vi.mock("@/lib/use-live-inbox", () => ({ useLiveInbox: (items: unknown) => items }));

const hit = {
  conversationId: "conv-1",
  otherParticipant: { id: "u2", displayName: "Alice Mentor" },
  messageId: "msg-1",
  source: "annotation" as const,
  annotationId: "ann-1",
  authorId: "u2",
  authorName: "Alice Mentor",
  messageKind: "video" as const,
  createdAt: "2026-12-19T10:00:00.000Z",
  excerpt: "Le déploiement a échoué <b>",
  highlights: [[3, 14]] as Array<[number, number]>,
};

describe("chat search on the web (#241 lot 3)", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("splits excerpts on highlights and links to the hit", () => {
    expect(excerptParts(hit)).toEqual([
      { text: "Le ", match: false },
      { text: "déploiement", match: true },
      { text: " a échoué <b>", match: false },
    ]);
    expect(excerptParts({ excerpt: "abc", highlights: [[2, 9], [0, 1]] })).toEqual([
      { text: "a", match: true },
      { text: "bc", match: false },
    ]);
    expect(hitHref(hit)).toBe("/messages/conv-1?message=msg-1");
  });

  it("prepends an older page without duplicates", () => {
    const current = [{ id: "m3" }, { id: "m4" }];
    expect(prependOlder(current, [{ id: "m1" }, { id: "m2" }, { id: "m3" }]).map((m) => m.id)).toEqual([
      "m1",
      "m2",
      "m3",
      "m4",
    ]);
  });

  it("relays the search with its query string", async () => {
    vi.mocked(cookies).mockResolvedValue({
      get: (name: string) => (name === "access_token" ? { value: "jwt" } : undefined),
    } as Awaited<ReturnType<typeof cookies>>);
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ items: [], pagination: { page: 1, limit: 20, hasMore: false } }), { status: 200 }),
    );
    const res = await searchGet(new Request("http://localhost/api/conversations/search?q=d%C3%A9ploiement&page=2"));
    expect(res.status).toBe(200);
    expect(fetchMock.mock.calls[0]![0]).toBe("http://api.test:4000/conversations/search?q=d%C3%A9ploiement&page=2");
  });

  it("searches from the inbox, shows highlighted hits as text, and clears", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ items: [hit], pagination: { page: 1, limit: 20, hasMore: false } }), { status: 200 }),
    );
    renderWithI18n(<MessagesInbox items={[]} selectedId={null} locale="fr" />);
    const input = screen.getByTestId("messages-search-input");

    fireEvent.change(input, { target: { value: "d" } });
    await new Promise((r) => setTimeout(r, 350));
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "déploiement" } });
    const link = await screen.findByTestId("messages-search-hit");
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/conversations/search?q=d%C3%A9ploiement&page=1");
    expect(link.getAttribute("href")).toBe("/messages/conv-1?message=msg-1");
    expect(link.querySelector("mark")?.textContent).toBe("déploiement");
    // The excerpt is text, never HTML.
    expect(link.querySelector("b")).toBeNull();
    expect(link.textContent).toContain("<b>");
    expect(link.textContent).toContain("Annotation de Alice Mentor");

    fireEvent.click(screen.getByTestId("messages-search-clear"));
    await waitFor(() => expect(screen.queryByTestId("messages-search-results")).toBeNull());
    expect(screen.getByText(/Aucune conversation|Pas encore/)).toBeTruthy();
  });

  it("says when nothing matches", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ items: [], pagination: { page: 1, limit: 20, hasMore: false } }), { status: 200 }),
    );
    renderWithI18n(<MessagesInbox items={[]} selectedId={null} locale="fr" />);
    fireEvent.change(screen.getByTestId("messages-search-input"), { target: { value: "introuvable" } });
    expect((await screen.findByTestId("messages-search-empty")).textContent).toBe("Aucun message ne correspond.");
  });
});
