/** Missions, slice 11 (Docs/product/missions.md): posting again. */
import type {
  Mission,
  MissionApplication,
  MissionInvitation,
  MissionInvitationCandidate,
  MissionInvitationsResponse,
  Skill,
} from "@allaboard/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MissionApplyPanel } from "@/components/features/mission-apply-panel";
import { MissionBoard } from "@/components/features/mission-board";
import { MissionForm } from "@/components/features/mission-form";
import { MissionInvitePanel } from "@/components/features/mission-invite-panel";
import { renderWithI18n } from "./i18n-test-utils";

const refresh = vi.fn();
const push = vi.fn();
vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ refresh, push }),
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/features/push-toggle", () => ({ PushToggle: () => null }));
const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError } }));

const mission: Mission = {
  id: "m1",
  kind: "freelance",
  title: "Booking form",
  description: "An accessible booking form.",
  places: 2,
  acceptedCount: 0,
  status: "open",
  applicationsOpen: true,
  skills: [],
  author: { id: "sofia", displayName: "Sofia" },
  createdAt: "2026-12-30T00:00:00.000Z",
  updatedAt: "2026-12-30T00:00:00.000Z",
};
const person = (name: string) => ({ id: name.toLowerCase(), displayName: name });
const candidate = (name: string, validated = false): MissionInvitationCandidate => ({
  person: person(name),
  mission: { id: "old", title: "First form" },
  validated,
});
const invitation = (name: string, status: MissionInvitation["status"]): MissionInvitation => ({
  person: person(name),
  status,
  invitedAt: "2026-12-30T10:00:00.000Z",
});

const fetchMock = vi.fn();
const requests = () =>
  fetchMock.mock.calls.map(([url, init]) => `${init.method} ${url} ${init.body ?? ""}`.trim());
const plain = (element: Element | null) => element?.textContent?.replace(/\u00a0/g, " ");
const show = (children: ReactNode) =>
  renderWithI18n(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}
    >
      {children}
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset().mockImplementation(async () => new Response(null, { status: 204 }));
  refresh.mockReset();
  push.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the author invites past participants", () => {
  const panel = (data: Partial<MissionInvitationsResponse>) =>
    show(<MissionInvitePanel missionId="m1" data={{ items: [], candidates: [], ...data }} />);

  it("sends an invitation in one click, and takes it back", async () => {
    panel({ candidates: [candidate("Alice", true)], items: [invitation("Marc", "pending")] });
    const row = screen.getByTestId("mission-candidate");
    expect(plain(row)).toContain("A participé à « First form »");
    expect(plain(row)).toContain("Validé");
    expect(within(row).getByRole("button", { name: "Écrire à Alice" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Inviter Alice" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByTestId("mission-invite-cancel"));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
    expect(requests()).toEqual([
      'POST /api/missions/m1/invitations {"userId":"alice"}',
      "DELETE /api/missions/m1/invitations/marc",
    ]);
  });

  it("shows each answer, and cancels only what waits", () => {
    panel({
      items: [
        invitation("Alice", "accepted"),
        invitation("Marc", "declined"),
        invitation("Lina", "pending"),
      ],
    });
    expect(screen.getAllByTestId("mission-invited").map((row) => plain(row))).toEqual([
      "AliceA rejoint la mission",
      "MarcA décliné",
      expect.stringContaining("Invitation en attente"),
    ]);
    expect(screen.getAllByTestId("mission-invite-cancel")).toHaveLength(1);
  });

  it("shows five people first", () => {
    const names = ["A", "B", "C", "D", "E", "F", "G"];
    panel({ candidates: names.map((name) => candidate(name)) });
    expect(screen.getAllByTestId("mission-candidate")).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "Voir 2 autres personnes" }));
    expect(screen.getAllByTestId("mission-candidate")).toHaveLength(7);
  });

  it("says when it is full, and disappears when there is nothing to do", () => {
    panel({ items: [invitation("Lina", "pending")], blocker: "mission_full" });
    expect(screen.getByTestId("mission-invite").textContent).toContain("Toutes les places sont prises");
    cleanup();
    panel({});
    expect(screen.queryByTestId("mission-invite")).toBeNull();
    for (const blocker of ["mission_closed", "mission_ended", "mission_hidden"] as const) {
      panel({ items: [invitation("Alice", "accepted")], blocker });
      expect(screen.queryByTestId("mission-invite")).toBeNull();
      cleanup();
    }
  });

  it("says why an invitation is refused", async () => {
    fetchMock.mockImplementation(async () =>
      Response.json({ error: "mission_invitation_declined" }, { status: 409 }),
    );
    panel({ candidates: [candidate("Alice")] });
    fireEvent.click(screen.getByTestId("mission-invite-send"));
    expect((await screen.findByRole("alert")).textContent).toContain("a décliné l’invitation");
  });
});

describe("the invited person", () => {
  const page = (more: Partial<Mission>) =>
    show(<MissionApplyPanel mission={{ ...mission, ...more }} viewerId="alice" />);

  it("joins or says no, in place of the form", async () => {
    page({ viewerInvitation: { canJoin: true } });
    expect(screen.queryByTestId("mission-apply-form")).toBeNull();
    expect(plain(screen.getByTestId("mission-invitation"))).toContain("Sofia t’invite");
    fireEvent.click(screen.getByRole("button", { name: "Rejoindre la mission" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Non merci" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
    expect(requests()).toEqual([
      'PATCH /api/missions/m1/invitations/mine {"status":"accepted"}',
      'PATCH /api/missions/m1/invitations/mine {"status":"declined"}',
    ]);
  });

  it("reads the invitation before an older answer, also once the mission started", () => {
    page({
      viewerInvitation: { canJoin: true },
      viewerApplication: { id: "a1", status: "rejected" },
      status: "in_progress",
      applicationsOpen: false,
      applicationsClosedReason: "started",
    });
    expect(screen.getByTestId("mission-invitation-join")).toBeTruthy();
    expect(screen.queryByTestId("mission-application-status")).toBeNull();
    expect(screen.queryByTestId("mission-closed")).toBeNull();
  });

  it("can only decline while it is full, and learns when it is too late", async () => {
    page({ viewerInvitation: { canJoin: false } });
    expect(plain(screen.getByTestId("mission-invitation"))).toContain("toutes les places sont prises");
    expect(screen.queryByTestId("mission-invitation-join")).toBeNull();
    cleanup();
    fetchMock.mockImplementation(async () =>
      Response.json({ error: "mission_full" }, { status: 409 }),
    );
    page({ viewerInvitation: { canJoin: true } });
    fireEvent.click(screen.getByTestId("mission-invitation-join"));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Toutes les places sont prises."));
    // The page is read again: it says so too.
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe("the board", () => {
  const application: MissionApplication = {
    id: "a1",
    missionId: "m1",
    applicant: { id: "alice", displayName: "Alice" },
    message: "",
    status: "accepted",
    createdAt: "2026-12-30T00:00:00.000Z",
  };
  const board = (more: Partial<Mission> = {}, props: Partial<Parameters<typeof MissionBoard>[0]> = {}) =>
    show(
      <MissionBoard
        authored={[{ mission: { ...mission, ...more }, applications: [application] }]}
        applications={[]}
        canPost
        {...props}
      />,
    );

  it("puts the invitations first", () => {
    board({}, {
      authored: [],
      invitations: [
        {
          mission: { ...mission, workMode: "remote" },
          invitedAt: "2026-12-30T10:00:00.000Z",
        },
      ],
    });
    const row = screen.getByTestId("mission-invitation-row");
    expect(plain(row)).toContain("Proposée par Sofia");
    expect(plain(row)).toContain("À distance");
    expect(within(row).getByTestId("mission-invitation-join")).toBeTruthy();
    cleanup();
    board();
    expect(screen.queryByTestId("mission-invitations")).toBeNull();
  });

  it("says who joined by invitation, in place of a message", () => {
    board({}, {
      authored: [{ mission, applications: [{ ...application, joinedByInvitation: true }] }],
    });
    expect(plain(screen.getByTestId("mission-joined"))).toBe("A rejoint sur invitation.");
  });

  it("copies any mission, closed ones included, but not a hidden one", () => {
    for (const status of ["open", "in_progress", "completed", "cancelled"] as const) {
      board({ status });
      expect(screen.getByTestId("mission-copy").getAttribute("href")).toBe("/missions/new?from=m1");
      cleanup();
    }
    board({ hidden: true });
    expect(screen.queryByTestId("mission-copy")).toBeNull();
    cleanup();
    // No longer a mentor: nothing to post it with.
    board({}, { canPost: false });
    expect(screen.queryByTestId("mission-copy")).toBeNull();
  });
});

it("fills a new mission with an older one, without its dates", async () => {
  const skill = (id: string): Skill => ({ id, slug: id, label: id, active: true });
  fetchMock.mockImplementation(async (url: string) =>
    Response.json(url.includes("alert-reach") ? {} : { item: { ...mission, id: "m2" } }),
  );
  show(
    <MissionForm
      skills={[skill("react"), skill("docker")]}
      copyOf={{
        ...mission,
        githubRepoUrl: "https://github.com/allaboard/web",
        compensation: "400 €",
        places: 3,
        workMode: "on_site",
        city: "Lyon",
        workload: "Un week-end",
        startsAt: "2026-01-01T00:00:00.000Z",
        endsAt: "2026-02-01T00:00:00.000Z",
        applyBy: "2026-01-01T00:00:00.000Z",
        // The second one was retired since.
        skills: [skill("react"), skill("flash")],
      }}
    />,
  );
  expect(fetchMock.mock.calls.every(([url]) => String(url).includes("alert-reach"))).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Publier la mission" }));
  await waitFor(() => expect(push).toHaveBeenCalledWith("/missions/m2"));
  const [url, init] = fetchMock.mock.calls.find(([, options]) => options?.method === "POST")!;
  expect(url).toBe("/api/missions");
  expect(JSON.parse(init.body as string)).toEqual({
    kind: "freelance",
    title: "Booking form",
    description: "An accessible booking form.",
    githubRepoUrl: "https://github.com/allaboard/web",
    compensation: "400 €",
    places: 3,
    workMode: "on_site",
    city: "Lyon",
    workload: "Un week-end",
    startsAt: null,
    endsAt: null,
    applyBy: null,
    skillIds: ["react"],
  });
});
