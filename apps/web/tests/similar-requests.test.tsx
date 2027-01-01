import type { SimilarHelpRequest } from "@allaboard/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/help-requests/similar/route";
import { SimilarRequests, SIMILAR_WAIT_MS } from "@/components/features/similar-requests";
import { renderWithI18n } from "./i18n-test-utils";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href, target }: { children: React.ReactNode; href: string; target?: string }) => (
    <a href={href} target={target}>
      {children}
    </a>
  ),
}));

const solved: SimilarHelpRequest = {
  id: "r-1",
  title: "J'ai cassé ma branche avec un rebase interactif",
  status: "resolved",
  responsesCount: 2,
  createdAt: "2026-12-30T10:00:00.000Z",
  helpful: { excerpt: "Regardez `git reflog` d'abord.", hasCode: true, authorName: "Alice" },
};
const open: SimilarHelpRequest = {
  id: "r-2",
  title: "Rebase ou merge ?",
  status: "open",
  responsesCount: 0,
  createdAt: "2026-12-31T10:00:00.000Z",
};

let asked: string[] = [];
let answer: (title: string) => Response;

beforeEach(() => {
  vi.useFakeTimers();
  asked = [];
  answer = () => Response.json({ items: [solved, open] });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const title = new URL(url, "http://site").searchParams.get("title")!;
      asked.push(title);
      return answer(title);
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function start() {
  const client = new QueryClient();
  const ui = (title: string) => (
    <QueryClientProvider client={client}>
      <SimilarRequests title={title} />
    </QueryClientProvider>
  );
  const { rerender } = renderWithI18n(ui(""));
  return (title: string) => rerender(ui(title));
}
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** The pause in the typing, then the answer. */
async function wait(ms = SIMILAR_WAIT_MS) {
  await pass(ms);
  await pass(10);
}

describe("SimilarRequests", () => {
  it("shows the solution first, and opens it beside the form", async () => {
    const type = start();
    type("rebase cassé");
    await wait();

    const list = screen.getByRole("region", { name: "2 demandes proches ont déjà été posées" });
    const [first, second] = within(list).getAllByTestId("similar-request");
    expect(first!.textContent).toContain("Résolue");
    expect(first!.textContent).toContain("Regardez git reflog d’abord.");
    expect(first!.textContent).toContain("La réponse de Alice a aidé");
    expect(first!.textContent).toContain("Avec du code");
    expect(second!.textContent).toContain("Sans réponse");
    expect(second!.textContent).not.toContain("a aidé");
    const link = within(first!).getByRole("link");
    expect(link.getAttribute("href")).toBe("/requests/r-1");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.textContent).toContain("(nouvel onglet)");
    expect(screen.getByRole("status").textContent).toBe("2 demandes proches ont déjà été posées");
  });

  it("asks once the typing pauses, and never for a single word", async () => {
    const type = start();
    type("rebase");
    await wait();
    expect(asked).toEqual([]);
    type("rebase c");
    await wait(SIMILAR_WAIT_MS / 2);
    type("rebase cassé ");
    await wait();
    expect(asked).toEqual(["rebase cassé"]);
  });

  it("keeps the list while typing goes on, and removes it with the title", async () => {
    const type = start();
    type("rebase cassé");
    await wait();
    answer = () => new Response(null, { status: 404 });
    type("rebase cassé hier");
    expect(screen.queryByTestId("similar-requests")).not.toBeNull();
    // An API without the route, or down: nothing shows, not even an error.
    await wait();
    expect(screen.queryByTestId("similar-requests")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("");

    type("rebase cassé");
    await wait();
    expect(screen.queryByTestId("similar-requests")).not.toBeNull();
    type("");
    expect(screen.queryByTestId("similar-requests")).toBeNull();
  });

  it("shows nothing when nothing is close", async () => {
    answer = () => Response.json({ items: [] });
    const type = start();
    type("une question nouvelle");
    await wait();
    expect(asked).toHaveLength(1);
    expect(screen.queryByTestId("similar-requests")).toBeNull();
  });
});

describe("GET /api/help-requests/similar", () => {
  it("passes the title on to the API", async () => {
    vi.stubEnv("API_URL", "http://api.test");
    const res = await GET(new Request("http://site/api/help-requests/similar?title=N%2B1+%26+SQL"));
    expect(asked).toEqual(["N+1 & SQL"]);
    expect(vi.mocked(fetch).mock.calls[0]![0]).toMatch(/\/help-requests\/similar\?title=N%2B1\+%26\+SQL$/);
    expect(await res.json()).toEqual({ items: [solved, open] });
    vi.unstubAllEnvs();
  });
});
