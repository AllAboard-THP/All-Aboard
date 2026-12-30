/** Missions, slice 8 (Docs/product/missions.md): alerts about new missions. */
import type { Skill } from "@allaboard/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { useEffect, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MissionAlertChoices, MissionAlertOffer } from "@/components/features/mission-alerts";
import { MissionForm } from "@/components/features/mission-form";
import { NewMissionLabel, NewMissions } from "@/components/features/new-missions";
import { renderWithI18n } from "./i18n-test-utils";

const refresh = vi.fn();
/** One router for the whole test, as in Next: a new one would run the effects again. */
const router = { refresh, push: vi.fn() };
vi.mock("@/i18n/navigation", () => ({ useRouter: () => router, Link: "a" }));

let push = "off";
vi.mock("@/components/features/push-toggle", () => ({
  PushToggle: function Bell({ onStateChange }: { onStateChange?: (state: string) => void }) {
    useEffect(() => onStateChange?.(push), [onStateChange]);
    return <button type="button">bell</button>;
  },
}));

const skill = (id: string, label: string): Skill => ({ id, slug: id, label, active: true });
const react = skill("s1", "React");
const docker = skill("s2", "Docker");

const fetchMock = vi.fn();
const calls = () => fetchMock.mock.calls.map(([url, init]) => `${init?.method ?? "GET"} ${url}`);
const show = (children: ReactNode) =>
  renderWithI18n(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}
    >
      {children}
    </QueryClientProvider>,
  );

beforeEach(() => {
  push = "off";
  refresh.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset().mockImplementation(async () => new Response(null, { status: 204 }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("MissionAlertOffer", () => {
  it("turns an alert on, then off", async () => {
    show(<MissionAlertOffer skills={[react]} initial={[]} />);
    expect(screen.queryByTestId("mission-alert-hint")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "M’alerter des missions React" }));
    expect((await screen.findByRole("status")).textContent).toBe("Alertes React activées.");
    expect(refresh).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Désactiver les alertes React" }));
    await screen.findByRole("button", { name: "M’alerter des missions React" });
    expect(calls()).toEqual(["PUT /api/me/mission-alerts/s1", "DELETE /api/me/mission-alerts/s1"]);
  });

  it("says where the alerts show, and offers the bell only when it is off", () => {
    const hint = () => screen.getByTestId("mission-alert-hint");
    show(<MissionAlertOffer skills={[react]} initial={["s1"]} />);
    expect(hint().textContent).toContain("Active la cloche");
    cleanup();
    push = "on";
    show(<MissionAlertOffer skills={[react]} initial={["s1"]} />);
    expect(hint().textContent).toContain("trois par jour au plus");
    expect(screen.getByText("bell").closest("span")!.className).toBe("hidden");
    cleanup();
    // No notification possible here: the app is the only place.
    push = "hidden";
    show(<MissionAlertOffer skills={[react]} initial={["s1"]} />);
    expect(hint().textContent).toContain("s’afficheront dans « Missions »");
    expect(hint().textContent).not.toContain("cloche");
  });

  it("keeps each skill apart, and stays silent without any", () => {
    show(<MissionAlertOffer skills={[react, docker]} initial={["s2"]} />);
    expect(screen.getAllByTestId("mission-alert-on")).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toBe("Alertes Docker activées.");
    cleanup();
    show(<MissionAlertOffer skills={[]} initial={[]} />);
    expect(screen.queryByTestId("mission-alert-offer")).toBeNull();
  });

  it("does not claim an alert that was not saved", async () => {
    fetchMock.mockResolvedValue(Response.json({ error: "skill_not_found" }, { status: 404 }));
    show(<MissionAlertOffer skills={[react]} initial={[]} />);
    fireEvent.click(screen.getByTestId("mission-alert-on"));
    await screen.findByRole("alert");
    expect(screen.getByTestId("mission-alert-on")).toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();
  });
});

it("MissionAlertChoices lists every skill, and saves each one at once", async () => {
  show(<MissionAlertChoices skills={[docker, react]} initial={["s1"]} />);
  const pressed = (name: string) =>
    screen.getByRole("button", { name }).getAttribute("aria-pressed");
  expect([pressed("Docker"), pressed("React")]).toEqual(["false", "true"]);
  fireEvent.click(screen.getByRole("button", { name: "Docker" }));
  await waitFor(() => expect(pressed("Docker")).toBe("true"));
  fireEvent.click(screen.getByRole("button", { name: "React" }));
  await waitFor(() => expect(pressed("React")).toBe("false"));
  expect(calls()).toEqual(["PUT /api/me/mission-alerts/s2", "DELETE /api/me/mission-alerts/s1"]);
});

describe("NewMissions", () => {
  const list = (ids: string[], count: number) => (
    <NewMissions ids={ids} count={count}>
      {["m1", "m2", "m3"].map((id) => (
        <div key={id} data-testid={id}>
          <NewMissionLabel missionId={id} />
        </div>
      ))}
    </NewMissions>
  );
  const labelled = () =>
    ["m1", "m2", "m3"].filter((id) => screen.getByTestId(id).textContent === "Nouvelle");

  it("empties the count once, and keeps the labels while the page is open", async () => {
    const { rerender } = renderWithI18n(list(["m1"], 2));
    expect(labelled()).toEqual(["m1"]);
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    // The refresh: the server no longer calls it new.
    rerender(list([], 0));
    expect(labelled()).toEqual(["m1"]);
    // Published while the page is open.
    rerender(list(["m3"], 1));
    expect(labelled()).toEqual(["m1", "m3"]);
    await waitFor(() => expect(calls()).toHaveLength(2));
    expect(calls()[0]).toBe("POST /api/me/mission-alerts/seen");
  });

  it("asks for nothing without news", async () => {
    renderWithI18n(list([], 0));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(labelled()).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("the mission form", () => {
  const pick = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

  it("says how many members have an alert, when they are enough", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      Response.json(url.includes("s2") ? { members: 12 } : {}),
    );
    show(<MissionForm skills={[react, docker]} />);
    expect(fetchMock).not.toHaveBeenCalled();
    pick("React");
    await waitFor(() => expect(calls()).toEqual(["GET /api/missions/alert-reach?skillIds=s1"]));
    expect(screen.queryByTestId("mission-alert-reach")).toBeNull();
    pick("Docker");
    expect((await screen.findByTestId("mission-alert-reach")).textContent).toBe(
      "12 membres ont une alerte sur ces compétences.",
    );
    pick("React");
    pick("Docker");
    expect(screen.queryByTestId("mission-alert-reach")).toBeNull();
  });

  it("says nothing when a mission is edited: nobody is alerted", async () => {
    show(
      <MissionForm
        skills={[react]}
        initial={{
          id: "m1",
          kind: "freelance",
          title: "Booking form",
          description: "An accessible booking form.",
          places: 1,
          acceptedCount: 0,
          status: "open",
          applicationsOpen: true,
          skills: [react],
          author: { id: "sofia", displayName: "Sofia" },
          createdAt: "2026-12-30T00:00:00.000Z",
          updatedAt: "2026-12-30T00:00:00.000Z",
        }}
      />,
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
