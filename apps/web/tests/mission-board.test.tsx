import type { Mission, MissionApplication } from "@allaboard/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";

import { MissionBoard } from "@/components/features/mission-board";
import { renderWithI18n } from "./i18n-test-utils";

const refresh = vi.fn();

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn() }),
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

// Its own tests are in push-web.test.ts: here it would ask the API whether push is on.
vi.mock("@/components/features/push-toggle", () => ({
  PushToggle: () => <button type="button">push</button>,
}));

const mission: Mission = {
  id: "m1",
  kind: "freelance",
  title: "Booking form",
  description: "An accessible booking form.",
  places: 2,
  acceptedCount: 1,
  applicationCount: 1,
  status: "open",
  applicationsOpen: true,
  skills: [],
  author: { id: "sofia", displayName: "Sofia" },
  createdAt: "2026-12-29T00:00:00.000Z",
  updatedAt: "2026-12-29T00:00:00.000Z",
};
const application: MissionApplication = {
  id: "a1",
  missionId: "m1",
  applicant: { id: "alice", displayName: "Alice" },
  message: "I build forms.",
  status: "accepted",
  createdAt: "2026-12-29T00:00:00.000Z",
};

function renderBoard(more: Partial<Mission> = {}, applications = [application]) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return renderWithI18n(
    <QueryClientProvider client={queryClient}>
      <MissionBoard
        authored={[{ mission: { ...mission, ...more }, applications }]}
        applications={[]}
        canPost
      />
    </QueryClientProvider>,
  );
}

describe("MissionBoard, the applicant's side", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
    refresh.mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const renderMine = (mine: MissionApplication) =>
    renderWithI18n(
      <QueryClientProvider client={new QueryClient()}>
        <MissionBoard authored={[]} applications={[{ mission, application: mine }]} canPost={false} />
      </QueryClientProvider>,
    );

  it("marks new answers as seen, once they are on screen", async () => {
    renderMine({ ...application, status: "rejected", unseen: true });
    expect(screen.getByText("Non retenue")).toBeTruthy();
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      "/api/me/mission-applications/seen",
    ]);
  });

  it("asks for nothing when there is no news", async () => {
    renderMine(application);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("MissionBoard, the author's side", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset().mockResolvedValue(Response.json({ item: mission }));
    refresh.mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const sent = () => JSON.parse(fetchMock.mock.calls[0]![1].body as string);

  it("keeps its order while the page is open", () => {
    const entry = (id: string, title: string) => ({
      mission: { ...mission, id, title },
      applications: [],
    });
    const [first, second, posted] = [entry("a", "First"), entry("b", "Second"), entry("c", "New")];
    const board = (authored: (typeof first)[]) => (
      <QueryClientProvider client={new QueryClient()}>
        <MissionBoard authored={authored} applications={[]} canPost />
      </QueryClientProvider>
    );
    const titles = () =>
      screen.getAllByTestId("mission-board-card").map((card) => card.querySelector("a")!.textContent);
    const { rerender, unmount } = renderWithI18n(board([first!, second!]));
    expect(titles()).toEqual(["First", "Second"]);
    // Answered: the API now sends it last.
    rerender(board([posted!, second!, first!]));
    expect(titles()).toEqual(["New", "First", "Second"]);
    unmount();
    renderWithI18n(board([second!, first!]));
    expect(titles()).toEqual(["Second", "First"]);
  });

  it("starts a mission once someone is accepted", async () => {
    renderBoard({ acceptedCount: 0 }, []);
    expect(screen.queryByTestId("mission-start")).toBeNull();
    cleanup();
    renderBoard();
    fireEvent.click(screen.getByTestId("mission-start"));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(sent()).toEqual({ status: "in_progress" });
  });

  it("opens the applications of a started mission again", async () => {
    renderBoard({ status: "in_progress", applicationsOpen: false });
    expect(screen.queryByTestId("mission-start")).toBeNull();
    fireEvent.click(screen.getByTestId("mission-reopen"));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(sent()).toEqual({ status: "open" });
  });

  it("says what to do once the end date has passed", () => {
    renderBoard({ applicationsOpen: false, applicationsClosedReason: "ended" });
    expect(screen.getByTestId("mission-ended-note")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Valider le travail" })).toBeTruthy();
  });

  it("suspends decisions on a hidden mission", () => {
    renderBoard({ hidden: true, applicationsOpen: false }, [
      application,
      { ...application, id: "a2", status: "pending" },
    ]);
    expect(screen.getByText("Masquée par la modération")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Accepter" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Valider le travail" })).toBeNull();
  });

  it("closes the applications left waiting on a mission that is over", () => {
    renderBoard({ status: "completed", applicationsOpen: false }, [
      { ...application, status: "pending" },
    ]);
    expect(screen.getByText("Mission close")).toBeTruthy();
  });
});
