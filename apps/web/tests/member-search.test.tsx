import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { cookies } from "next/headers";
import { toast } from "sonner";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MemberSearchResponse, MemberSearchResult, Skill } from "@allaboard/types";
import { resolveAppSidebarActiveId } from "@allaboard/ui/patterns/app-sidebar-nav";
import MembersPage, { metadata } from "@/app/[locale]/(app)/members/page";
import { MemberSearchContent } from "@/components/features/member-search-content";
import { MemberSearchForm } from "@/components/features/member-search-form";
import { SearchableQuestion } from "@/components/features/searchable-question";
import { isMemberNameReady, memberSearchHref, parseMemberSearchParams } from "@/lib/member-search";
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

/** Docs/product/member-search.md. */

const SKILLS: Skill[] = [
  { id: "s1", slug: "react", label: "React", active: true },
  { id: "s2", slug: "ruby-on-rails", label: "Ruby on Rails", active: true },
];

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
      return String(input).endsWith("/skills") ? Response.json({ items: SKILLS }) : answer();
    }),
  );
});

/** The searches sent to the API, without the list of skills. */
const searches = () =>
  calls.filter(({ url }) => !url.endsWith("/skills")).map(({ url }) => new URL(url).search);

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
  const open = async (q?: string, more: Record<string, string> = {}) => {
    const page = await MembersPage({
      searchParams: Promise.resolve({ ...(q === undefined ? {} : { q }), ...more }),
    });
    // An async component: React only renders it on the server.
    renderWithI18n(page.type === MemberSearchContent ? await MemberSearchContent(page.props) : page);
  };
  const found = (items: MemberSearchResult[], hasMore = false, page = 1) => {
    answer = () =>
      Response.json({ items, pagination: { page, limit: 24, hasMore } } satisfies MemberSearchResponse);
  };
  const summary = () => screen.getByTestId("members-summary").textContent;
  const field = () => screen.getByLabelText<HTMLInputElement>("Nom du membre à trouver");

  it("shows nobody before a name is typed", async () => {
    await open();
    expect(field().value).toBe("");
    expect(summary()).toBe("");
    expect(screen.queryByTestId("members-results")).toBeNull();
    expect(searches()).toEqual([]);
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
    expect(searches()).toEqual(["?q=zo%C3%A9+m"]);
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
    expect(searches()).toEqual([]);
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

  it("finds the members vouched for in a skill, without a total nor a ranking", async () => {
    found([result("u1"), result("u2")]);
    await open(undefined, { skill: "react" });
    expect(searches()).toEqual(["?skill=react"]);
    expect(screen.getByRole("button", { name: "Filtrer par compétence : React" })).toBeTruthy();
    expect(summary()).toBe("2 membres trouvés.");
    const hint = () => screen.queryByTestId("members-skill-hint")?.textContent;
    expect(hint()).toContain("Reconnus par un +1, un projet ou une mission validée");
    expect(hint()).toContain("L’ordre change chaque jour, ce n’est pas un classement.");
    expect(screen.queryByTestId("members-pages")).toBeNull();
    cleanup();

    // With a name, the order is the one of the names.
    await open("zoé", { skill: "react" });
    expect(searches().at(-1)).toBe("?q=zo%C3%A9&skill=react");
    expect(hint()).not.toContain("L’ordre change");
    cleanup();

    // A search by name says nothing of the kind.
    await open("zoé");
    expect(hint()).toBeUndefined();
  });

  it("turns the pages of a skill, and keeps the search", async () => {
    const pages = () =>
      within(screen.getByTestId("members-pages")).queryAllByRole("link").map((a) => a.getAttribute("href"));
    found([result("u1")], true, 2);
    await open("zoé", { skill: "react", page: "2" });
    expect(searches()).toEqual(["?q=zo%C3%A9&skill=react&page=2"]);
    expect(summary()).toBe("1 membre sur cette page.");
    expect(pages()).toEqual([
      "/members?q=zo%C3%A9&skill=react",
      "/members?q=zo%C3%A9&skill=react&page=3",
    ]);
    cleanup();

    found([], false, 9);
    await open(undefined, { skill: "react", page: "9" });
    expect(summary()).toBe("Il n’y a plus de membres sur cette page.");
    expect(pages()).toEqual(["/members?skill=react&page=8"]);
    // Someone was found, on the pages before.
    expect(screen.queryByText("Demander de l’aide à tous les membres")).toBeNull();
  });

  it("leads to a help request when nobody has the skill", async () => {
    found([]);
    await open(undefined, { skill: "react" });
    expect(summary()).toBe("Aucun membre reconnu en React parmi ceux qui apparaissent ici.");
    expect(
      screen.getByRole("link", { name: "Demander de l’aide à tous les membres" }).getAttribute("href"),
    ).toBe("/help/new");
    cleanup();
    await open("zoé", { skill: "react" });
    expect(summary()).toContain("Aucun membre reconnu en React ne correspond à ce nom.");
    expect(summary()).toContain("Certains membres choisissent de ne pas apparaître ici.");
    cleanup();

    answer = () => Response.json({ error: "skill_not_found" }, { status: 404 });
    await open(undefined, { skill: "cobol" });
    expect(summary()).toContain("Cette compétence n’est pas dans la liste.");
    expect(screen.getByRole("button", { name: /Toutes les compétences/ })).toBeTruthy();
  });

  it("needs a session, then comes back to the same search", async () => {
    signedIn(undefined);
    await open("zoé", { skill: "react" });
    expect(screen.getByRole("link", { name: "Connectez-vous" }).getAttribute("href")).toBe(
      `/login?returnTo=${encodeURIComponent("/members?q=zo%C3%A9&skill=react")}`,
    );
    expect(calls).toEqual([]);
  });

  it("stays out of search engines, under Crew in the sidebar", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(resolveAppSidebarActiveId("/members")).toBe("crew");
    expect(resolveAppSidebarActiveId("/crew")).toBe("crew");
  });

  it("reads the search from the address, and writes it back", () => {
    expect(parseMemberSearchParams({ q: ["zoé", "bob"] })).toEqual({ q: "zoé", page: 1 });
    expect(parseMemberSearchParams({})).toEqual({ page: 1 });
    expect(parseMemberSearchParams({ q: "a".repeat(300) }).q).toHaveLength(100);
    expect(parseMemberSearchParams({ skill: " react ", page: "3" })).toEqual({ skill: "react", page: 3 });
    // A search by name has one page.
    expect(parseMemberSearchParams({ q: "zoé", page: "3" }).page).toBe(1);
    for (const page of ["0", "-2", "1.5", "x"]) {
      expect(parseMemberSearchParams({ skill: "react", page }).page).toBe(1);
    }
    expect(memberSearchHref({ q: "  " })).toBe("/members");
    expect(memberSearchHref({ q: "zoé & co", page: 4 })).toBe("/members?q=zo%C3%A9+%26+co");
    expect(memberSearchHref({ skill: "react", page: 2 })).toBe("/members?skill=react&page=2");
    expect(isMemberNameReady("J M")).toBe(true);
    expect(isMemberNameReady("' - z")).toBe(false);
  });
});

describe("the search field", () => {
  const form = (props: Partial<ComponentProps<typeof MemberSearchForm>> = {}) => (
    <MemberSearchForm skills={SKILLS} placeholder="Nom" {...props} />
  );
  const field = () => screen.getByLabelText<HTMLInputElement>("Nom du membre à trouver");
  const submit = () => fireEvent.submit(screen.getByRole("search"));

  it("searches on Enter, not while typing, and follows Back", () => {
    const { rerender } = renderWithI18n(form());
    submit();
    fireEvent.change(field(), { target: { value: "zoé" } });
    expect(push).not.toHaveBeenCalled();
    submit();
    expect(push).toHaveBeenCalledWith("/members?q=zo%C3%A9");

    rerender(form({ q: "bob" }));
    expect(field().value).toBe("bob");
  });

  it("keeps the skill with the name, and takes the name off when it is erased", () => {
    renderWithI18n(form({ q: "zoé", skill: "react" }));
    fireEvent.change(field(), { target: { value: "bob" } });
    submit();
    expect(push).toHaveBeenLastCalledWith("/members?q=bob&skill=react");
    fireEvent.change(field(), { target: { value: "" } });
    submit();
    expect(push).toHaveBeenLastCalledWith("/members?skill=react");
  });

  it("offers each skill, from the first page and with the name", async () => {
    renderWithI18n(form({ q: "zoé", skill: "react" }));
    fireEvent.keyDown(screen.getByRole("button", { name: "Filtrer par compétence : React" }), { key: "Enter" });
    const options = await screen.findAllByRole("menuitem");
    expect(options.map((option) => [option.textContent, option.getAttribute("href")])).toEqual([
      ["Toutes les compétences", "/members?q=zo%C3%A9"],
      ["React", "/members?q=zo%C3%A9&skill=react"],
      ["Ruby on Rails", "/members?q=zo%C3%A9&skill=ruby-on-rails"],
    ]);
  });

  it("still searches by name when the skills could not be loaded", () => {
    renderWithI18n(form({ skills: [] }));
    expect(screen.queryByRole("button", { name: /compétence/ })).toBeNull();
    expect(field()).toBeTruthy();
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
    ["Oui, m’afficher", true, "Les membres peuvent vous trouver par votre nom et vos compétences reconnues."],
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

  it("says that a skill is enough to be found, before the answer", () => {
    show();
    expect(screen.getByTestId("searchable-question").textContent).toContain(
      "par leur nom, ou par une compétence reconnue",
    );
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
