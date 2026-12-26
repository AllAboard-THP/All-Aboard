import type { ProjectRepoCheck } from "@allaboard/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET as callback } from "@/app/api/me/github/callback/route";
import { GET as connect } from "@/app/api/me/github/connect/route";
import { GithubAccountCard } from "@/components/features/github-account-card";
import { ProjectJoinedPanel } from "@/components/features/project-joined-panel";
import { ProjectMyRepoProof } from "@/components/features/project-my-repo-proof";
import { githubReturnPath, githubResultOf, withGithubResult } from "@/lib/github-link";
import { ApiRequestError } from "@/lib/map-api-error";
import { renderWithI18n } from "./i18n-test-utils";

const checkProjectRepository = vi.fn();
const refresh = vi.fn();
const replace = vi.fn();
const token = vi.fn<() => string | undefined>();
const fetchMock = vi.fn();
let query = "";

vi.mock("@/lib/project-client", () => ({
  checkProjectRepository: (...args: unknown[]) => checkProjectRepository(...args),
}));
vi.mock("@/i18n/navigation", () => ({ useRouter: () => ({ refresh, replace }) }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/en/projects/p-1",
  useSearchParams: () => new URLSearchParams(query),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (token() ? { value: token() } : undefined) }),
}));

function show(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  renderWithI18n(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>, {
    locale: "en",
  });
}
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  query = "";
  for (const fn of [checkProjectRepository, refresh, replace, fetchMock]) fn.mockReset();
  checkProjectRepository.mockResolvedValue({});
  token.mockReset().mockReturnValue("jwt");
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("API_URL", "http://api.test:4000");
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("GithubAccountCard", () => {
  /** The API as the card sees it: each change is read again. */
  function serve(state: { configured: boolean; account: Record<string, unknown> | null }) {
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
      if (init.method === "DELETE") {
        state.account = null;
        return new Response(null, { status: 204 });
      }
      if (init.method === "PATCH") Object.assign(state.account!, JSON.parse(String(init.body)));
      return Response.json(state);
    });
  }
  const account = () => ({ login: "alice-dev", showOnProfile: false, linkedAt: "2026-12-25" });

  it("is hidden when the server has no GitHub app, or an older API", async () => {
    serve({ configured: false, account: null });
    show(<GithubAccountCard />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.queryByTestId("github-account-card")).toBeNull();
    cleanup();
    fetchMock.mockResolvedValue(Response.json({ error: "not_found" }, { status: 404 }));
    show(<GithubAccountCard />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId("github-account-card")).toBeNull();
  });

  it("explains before leaving, and comes back to the same page", async () => {
    serve({ configured: true, account: null });
    query = "github=denied";
    show(<GithubAccountCard />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/nothing changed/);
    click("Connect GitHub");
    expect(screen.getByText(/Only the id and the user name are kept/)).toBeTruthy();
    expect(screen.getByTestId("github-connect-go").getAttribute("href")).toBe(
      "/api/me/github/connect?returnTo=%2Fen%2Fprojects%2Fp-1",
    );
  });

  it("shows the account on the profile, then disconnects it once confirmed", async () => {
    serve({ configured: true, account: account() });
    query = "github=linked";
    show(<GithubAccountCard />);
    expect((await screen.findByRole("status")).textContent).toMatch(/GitHub is connected/);
    const box = screen.getByLabelText("Show my GitHub on my public profile");
    fireEvent.click(box);
    await waitFor(() => expect(box).toHaveProperty("checked", true));

    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await waitFor(() =>
      expect(screen.getByTestId("github-disconnect")).toHaveProperty("disabled", false),
    );
    click("Disconnect GitHub");
    expect(screen.getByText("alice-dev")).toBeTruthy();
    confirm.mockReturnValue(true);
    click("Disconnect GitHub");
    expect(await screen.findByRole("button", { name: "Connect GitHub" })).toBeTruthy();
    // The success of the connection is no longer true.
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("ProjectMyRepoProof", () => {
  const owner = (check: ProjectRepoCheck) =>
    show(<ProjectMyRepoProof projectId="p-1" check={check} isOwner />);
  const contributor = (check: ProjectRepoCheck) =>
    show(<ProjectMyRepoProof projectId="p-1" check={check} isOwner={false} />);

  it("invites to connect, and says why it did not work", () => {
    query = "github=already_linked";
    owner({ status: "not_connected" });
    expect(screen.getByText(/Prove that this repository is yours/)).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(/another All-Aboard member/);
    expect(screen.queryByTestId("project-repo-check")).toBeNull();
  });

  it("checks at once when back from GitHub, one time", async () => {
    query = "github=linked";
    owner({ status: "pending" });
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(checkProjectRepository).toHaveBeenCalledTimes(1);
    cleanup();
    // Opened later, still waiting for the background check: nothing is asked.
    query = "";
    owner({ status: "pending" });
    expect(screen.getByRole("status").textContent).toMatch(/a few minutes/);
    expect(checkProjectRepository).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ status: "none", reason: "no_commits" }, /add the e-mail address/, false],
    [{ status: "none", reason: "fork_without_commits" }, /is a fork/, false],
    [{ status: "failing", reason: "repository_missing" }, /cannot find this repository/, true],
  ] as const)("explains %o", (check, text, warned) => {
    owner(check);
    const reason = screen.getByTestId("project-repo-reason").textContent;
    expect(reason).toMatch(text);
    expect(/the badge will go/.test(reason ?? "")).toBe(warned);
  });

  it("tells a co-contributor about their name, not about a badge", () => {
    contributor({ status: "not_connected" });
    expect(screen.getByText(/their number shows next to your name/)).toBeTruthy();
    cleanup();
    contributor({ status: "verified" });
    expect(screen.getByText(/it shows next to your name/)).toBeTruthy();
    expect(screen.getByTestId("project-repo-check")).toBeTruthy();
    cleanup();
    contributor({ status: "failing", reason: "no_commits" });
    const reason = screen.getByTestId("project-repo-reason").textContent;
    expect(reason).toMatch(/add the e-mail address.*the mention next to your name will go/);
    expect(reason).not.toMatch(/badge/);
  });

  it("offers GitHub right after joining, and takes no for an answer", () => {
    show(<ProjectJoinedPanel projectId="p-1" />);
    click("Connect GitHub");
    // Without `?joined=1`: the offer is not made again on the way back.
    expect(screen.getByTestId("github-connect-go").getAttribute("href")).toBe(
      "/api/me/github/connect?returnTo=%2Fen%2Fprojects%2Fp-1",
    );
    click("Cancel");
    click("Later");
    expect(replace).toHaveBeenCalledWith("/projects/p-1", { scroll: false });
  });

  it("says when GitHub or the limit refuses a new check", async () => {
    owner({ status: "verified" });
    checkProjectRepository.mockRejectedValueOnce(new ApiRequestError(502, "github_unavailable"));
    click("Check again");
    expect(await screen.findByRole("alert")).toBeTruthy();
    checkProjectRepository.mockRejectedValueOnce(new ApiRequestError(429, "rate_limited"));
    click("Check again");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/10 checks/));
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("the way to GitHub and back", () => {
  const go = async (returnTo?: string) => {
    const search = returnTo === undefined ? "" : `?returnTo=${encodeURIComponent(returnTo)}`;
    const res = await connect(new Request(`http://web.test/api/me/github/connect${search}`));
    return [res.status, res.headers.get("location")];
  };
  const upstream = (status: number, location?: string) =>
    fetchMock.mockResolvedValueOnce(
      new Response(null, { status, headers: location ? { location } : {} }),
    );

  it("relays the redirect with the session", async () => {
    upstream(302, "https://github.com/login/oauth/authorize?x=1");
    expect(await go("/projects/p-1")).toEqual([302, "https://github.com/login/oauth/authorize?x=1"]);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("http://api.test:4000/me/github/connect?returnTo=%2Fprojects%2Fp-1");
    expect(init).toMatchObject({ headers: { authorization: "Bearer jwt" }, redirect: "manual" });
  });

  it("never shows an error page", async () => {
    upstream(503);
    expect(await go("/projects/p-1")).toEqual([302, "/projects/p-1?github=failed"]);
    token.mockReturnValue(undefined);
    expect(await go("/projects/p-1")).toEqual([302, "/login?returnTo=%2Fprojects%2Fp-1"]);
    upstream(503);
    const res = await callback(new Request("http://web.test/api/me/github/callback?state=s&code=c"));
    expect(res.headers.get("location")).toBe("/profile?github=failed");
    expect(fetchMock.mock.calls.at(-1)![0]).toBe(
      "http://api.test:4000/me/github/callback?state=s&code=c",
    );
  });

  it("only returns to a page of the site", () => {
    for (const bad of ["//evil.test", "/\\evil.test", "https://evil.test", "", null, "/a b", "/a\n"]) {
      expect(githubReturnPath(bad), String(bad)).toBe("/profile");
    }
    expect(withGithubResult("/projects?x=1", "linked")).toBe("/projects?x=1&github=linked");
    expect(githubResultOf("hacked")).toBeNull();
  });
});
