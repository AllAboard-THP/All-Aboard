import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { cookies } from "next/headers";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MemberSearchResponse, MemberSearchResult } from "@allaboard/types";
import { resolveAppSidebarActiveId } from "@allaboard/ui/patterns/app-sidebar-nav";
import MembersPage, { metadata } from "@/app/[locale]/(app)/members/page";
import { MemberSearchContent } from "@/components/features/member-search-content";
import { MemberSearchForm } from "@/components/features/member-search-form";
import { SearchableQuestion } from "@/components/features/searchable-question";
import { isMemberSearchReady, memberSearchHref, parseMemberSearchQuery } from "@/lib/member-search";
import frMessages from "../messages/fr.json";
import { renderWithI18n } from "./i18n-test-utils";

const push = vi.fn();
const refresh = vi.fn();
let pathname = "/feed";

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ push, refresh }),
  usePathname: () => pathname,
  Link: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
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
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

/** Docs/product/member-search.md, slice 1. */

let answer: () => Response;
let calls: Array<{ url: string; method: string; body?: unknown }>;

const signedIn = (token: string | undefined) =>
  vi.mocked(cookies).mockResolvedValue({
    get: (name: string) => (token && name === "access_token" ? { value: token } : undefined),
  } as Awaited<ReturnType<typeof cookies>>);

beforeEach(() => {
  pathname = "/feed";
  calls = [];
  answer = () => new Response("{}", { status: 200 });
  signedIn("jwt");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(input),
        method: init?.method ?? "GET",
        ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}),
      });
      return answer();
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const result = (id: string, more: Partial<MemberSearchResult> = {}): MemberSearchResult => ({
  member: { id, displayName: `Zoé ${id}` },
  connection: "none",
  ...more,
});

describe("/members", () => {
  const open = async (q?: string) => {
    const page = await MembersPage({ searchParams: Promise.resolve(q === undefined ? {} : { q }) });
    // An async component: React only renders it on the server.
    renderWithI18n(page.type === MemberSearchContent ? await MemberSearchContent(page.props) : page);
  };
  const found = (items: MemberSearchResult[], hasMore = false) => {
    answer = () =>
      Response.json({ items, pagination: { page: 1, limit: 24, hasMore } } satisfies MemberSearchResponse);
  };
  const summary = () => screen.getByTestId("members-summary").textContent;
  const field = () => screen.getByLabelText<HTMLInputElement>("Nom du membre à trouver");

  it("shows nobody before a name is typed", async () => {
    await open();
    expect(field().value).toBe("");
    expect(summary()).toBe("");
    expect(screen.queryByTestId("members-results")).toBeNull();
    expect(calls).toEqual([]);
  });

  it("leads to the profile of each result, with what tells them apart", async () => {
    found([
      result("u1", {
        member: { id: "u1", displayName: "Zoé Martin", headline: "Rails et tests" },
        connection: "connected",
        context: { kind: "help", id: "q1", title: "Requêtes N+1", answeredBy: "them" },
      }),
      result("u2", { connection: "outgoing" }),
      result("u3", { connection: "incoming" }),
      result("u4"),
    ]);
    await open(" zoé m ");
    expect(new URL(calls[0]!.url).search).toBe("?q=zo%C3%A9+m");
    expect(field().value).toBe("zoé m");
    expect(summary()).toBe("4 membres trouvés.");

    const rows = screen.getAllByTestId("members-result");
    expect(rows.map((row) => within(row).getAllByRole("link").map((a) => a.getAttribute("href")))).toEqual(
      [["/users/u1"], ["/users/u2"], ["/users/u3"], ["/users/u4"]],
    );
    expect(rows[0]!.textContent).toContain("Rails et tests");
    expect(rows[0]!.textContent).toContain("Dans votre équipage");
    expect(rows[0]!.textContent).toContain("A répondu à votre question « Requêtes N+1 »");
    expect(rows[1]!.textContent).toContain("Demande envoyée");
    expect(rows[2]!.textContent).toContain("Souhaite rejoindre votre équipage");
    expect(within(rows[3]!).queryByTestId("members-connection")).toBeNull();
  });

  it("asks for a more precise name, or says that nobody matches without saying why", async () => {
    found([result("u1")], true);
    await open("zoé");
    expect(summary()).toBe("Plus de 24 membres correspondent. Ajoutez une lettre ou le nom de famille.");
    cleanup();
    found([]);
    await open("zoé");
    expect(summary()).toContain("Aucun membre ne correspond à ce nom.");
    expect(summary()).toContain("Certains membres choisissent de ne pas apparaître ici.");
    expect(screen.queryByTestId("members-results")).toBeNull();
  });

  it("explains a refusal", async () => {
    await open("z");
    expect(summary()).toBe("Tapez au moins deux lettres.");
    expect(calls).toEqual([]);
    cleanup();

    answer = () => Response.json({ error: "rate_limited" }, { status: 429 });
    await open("zoé");
    expect(summary()).toContain("Réessayez un peu plus tard.");
    cleanup();

    answer = () => Response.json({ error: "database_unavailable" }, { status: 503 });
    await open("zoé");
    expect(screen.getByTestId("members-error").textContent).toContain("La recherche n’a pas fonctionné.");
    expect(summary()).toBe("");
  });

  it("needs a session, then comes back to the same search", async () => {
    signedIn(undefined);
    await open("zoé");
    expect(screen.getByRole("link", { name: "Connectez-vous" }).getAttribute("href")).toBe(
      `/login?returnTo=${encodeURIComponent("/members?q=zo%C3%A9")}`,
    );
    expect(calls).toEqual([]);
  });

  it("stays out of search engines, under Crew in the sidebar", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(resolveAppSidebarActiveId("/members")).toBe("crew");
    expect(resolveAppSidebarActiveId("/crew")).toBe("crew");
  });

  it("reads the name from the address", () => {
    expect(parseMemberSearchQuery({ q: ["zoé", "bob"] })).toBe("zoé");
    expect(parseMemberSearchQuery({})).toBe("");
    expect(parseMemberSearchQuery({ q: "a".repeat(300) })).toHaveLength(100);
    expect(memberSearchHref("  ")).toBe("/members");
    expect(memberSearchHref("zoé & co")).toBe("/members?q=zo%C3%A9+%26+co");
    expect(isMemberSearchReady("J M")).toBe(true);
    expect(isMemberSearchReady("' - z")).toBe(false);
  });
});

describe("the search field", () => {
  it("searches on Enter, not while typing, and follows Back", () => {
    const { rerender } = renderWithI18n(<MemberSearchForm />);
    const field = screen.getByLabelText<HTMLInputElement>("Nom du membre à trouver");
    fireEvent.submit(screen.getByRole("search"));
    fireEvent.change(field, { target: { value: "zoé" } });
    expect(push).not.toHaveBeenCalled();
    fireEvent.submit(screen.getByRole("search"));
    expect(push).toHaveBeenCalledWith("/members?q=zo%C3%A9");

    rerender(<MemberSearchForm query="bob" />);
    expect(field.value).toBe("bob");
  });
});

describe("the question to members who were never asked", () => {
  const show = () =>
    renderWithI18n(
      <QueryClientProvider client={new QueryClient()}>
        <SearchableQuestion />
      </QueryClientProvider>,
    );

  it.each([
    ["Oui, m’afficher", true, "Les membres peuvent vous trouver par votre nom."],
    ["Non", false, "Vous n’apparaissez pas dans la recherche."],
  ])("saves « %s », says where to change it, and goes away", async (button, searchable, text) => {
    show();
    fireEvent.click(screen.getByRole("button", { name: button }));
    await waitFor(() => expect(screen.queryByTestId("searchable-question")).toBeNull());
    expect(calls).toEqual([{ url: "/api/users/me", method: "PATCH", body: { searchable } }]);
    expect(vi.mocked(toast.success).mock.calls[0]![0]).toContain(text);
    expect(vi.mocked(toast.success).mock.calls[0]![0]).toContain("dans votre profil");
    expect(refresh).toHaveBeenCalled();
  });

  it("stays when the answer could not be saved", async () => {
    answer = () => new Response("{}", { status: 503 });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Non" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(screen.getByTestId("searchable-question")).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Non" }).disabled).toBe(false);
  });

  it("waits outside conversations, which take the height of the screen", () => {
    pathname = "/messages/c1";
    show();
    expect(screen.queryByTestId("searchable-question")).toBeNull();
  });
});
