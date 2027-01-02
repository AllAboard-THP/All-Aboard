import type { Mission } from "@allaboard/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";

import { MissionApplyPanel } from "@/components/features/mission-apply-panel";
import { GITHUB_REPO_RE } from "@/components/features/mission-form";
import { renderWithI18n } from "./i18n-test-utils";

const refresh = vi.fn();

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn() }),
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const mission: Mission = {
  id: "m1",
  kind: "personal_project",
  title: "Add passkeys",
  description: "Passkeys on a Next.js app.",
  places: 2,
  acceptedCount: 0,
  applicationCount: 0,
  status: "open",
  applicationsOpen: true,
  skills: [],
  author: { id: "mentor-1", displayName: "Alice" },
  createdAt: "2026-11-24T00:00:00.000Z",
  updatedAt: "2026-11-24T00:00:00.000Z",
};

function renderPanel(
  props: {
    mission?: Mission;
    viewerId?: string;
    signedIn?: boolean;
    alerts?: string[] | null;
  } = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return renderWithI18n(
    <QueryClientProvider client={queryClient}>
      <MissionApplyPanel
        mission={props.mission ?? mission}
        viewerId={props.viewerId ?? "dev-1"}
        signedIn={props.signedIn}
        alerts={props.alerts}
      />
    </QueryClientProvider>,
  );
}

describe("MissionApplyPanel", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    refresh.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows the author their management links instead of the form", () => {
    renderPanel({ viewerId: "mentor-1" });
    expect(screen.getByTestId("mission-author-actions")).toBeTruthy();
    expect(screen.queryByTestId("mission-apply-form")).toBeNull();
  });

  it("sends a visitor to the login page and back", () => {
    renderPanel({ viewerId: "", signedIn: false });
    const signIn = () => screen.queryByRole("link", { name: "Se connecter pour candidater" });
    expect(signIn()?.getAttribute("href")).toBe("/login?returnTo=%2Fmissions%2Fm1");
    expect(screen.queryByTestId("mission-apply-form")).toBeNull();
    cleanup();
    // Nothing to sign in for when nobody can apply.
    renderPanel({
      viewerId: "",
      signedIn: false,
      mission: { ...mission, applicationsOpen: false, applicationsClosedReason: "full" },
    });
    expect(signIn()).toBeNull();
    expect(screen.getByTestId("mission-closed")).toBeTruthy();
  });

  it("posts an application and refreshes", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ item: { id: "a1" } }), { status: 201 }),
    );
    renderPanel();
    fireEvent.change(screen.getByLabelText("Pourquoi toi ?"), {
      target: { value: "I shipped passkeys before." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Candidater" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/missions/m1/applications",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ message: "I shipped passkeys before." }),
      }),
    );
  });

  it("translates an API refusal", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "mission_not_open" }), { status: 409 }),
    );
    renderPanel();
    fireEvent.change(screen.getByLabelText("Pourquoi toi ?"), { target: { value: "Me" } });
    fireEvent.click(screen.getByRole("button", { name: "Candidater" }));
    expect(
      await screen.findByText("Cette mission n’accepte plus de candidatures."),
    ).toBeTruthy();
  });

  it("shows the viewer's application status and lets them withdraw", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    renderPanel({ mission: { ...mission, viewerApplication: { id: "a1", status: "accepted" } } });
    expect(screen.getByText("Ta candidature : Acceptée")).toBeTruthy();
    // Accepted: leaving is asked twice (missions.md, slice 7).
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    expect(screen.getByTestId("mission-withdraw-application").textContent).toBe("Quitter la mission");
    fireEvent.click(screen.getByTestId("mission-withdraw-application"));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByTestId("mission-withdraw-application"));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/missions/m1/applications/mine",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("says why a mission no longer takes applications", () => {
    const closed = (more: Partial<Mission>) => {
      renderPanel({ mission: { ...mission, applicationsOpen: false, ...more } });
      const text = screen.getByTestId("mission-closed").textContent;
      cleanup();
      return text;
    };
    expect(closed({ status: "in_progress", applicationsClosedReason: "started" })).toBe(
      "Les candidatures sont fermées : la mission a commencé.",
    );
    expect(closed({ applicationsClosedReason: "full" })).toBe("Toutes les places sont prises.");
    expect(
      closed({ applicationsClosedReason: "ended", endsAt: "2027-01-10T00:00:00.000Z" }),
    ).toBe("Cette mission s’est terminée le 10 janv. 2027.");
    expect(
      closed({ applicationsClosedReason: "deadline", applyBy: "2027-01-10T00:00:00.000Z" }),
    ).toBe("Les candidatures étaient ouvertes jusqu’au 10 janv. 2027.");
    expect(closed({ status: "completed", applicationsClosedReason: "closed" })).toBe(
      "Cette mission n’accepte plus de candidatures.",
    );
  });

  it("offers an alert for each skill of a mission that is closed to the viewer", () => {
    const skill = (id: string, label: string, active = true) => ({ id, slug: id, label, active });
    const full: Mission = {
      ...mission,
      applicationsOpen: false,
      applicationsClosedReason: "full",
      skills: [skill("s1", "React"), skill("s2", "Docker"), skill("s3", "Retired", false)],
    };
    renderPanel({ mission: full, alerts: ["s2"] });
    expect(screen.getAllByTestId("mission-alert-on").map((button) => button.textContent)).toEqual([
      "M’alerter des missions React",
    ]);
    expect(screen.getByRole("status").textContent).toBe("Alertes Docker activées.");
    cleanup();
    // A visitor, or a list that could not be read.
    renderPanel({ mission: full, signedIn: false });
    expect(screen.getByTestId("mission-closed")).toBeTruthy();
    expect(screen.queryByTestId("mission-alert-offer")).toBeNull();
  });

  it("does not leave an application waiting on a mission that is over", () => {
    renderPanel({
      mission: {
        ...mission,
        status: "completed",
        applicationsOpen: false,
        viewerApplication: { id: "a1", status: "pending" },
      },
    });
    expect(screen.getByText("Ta candidature : Mission close")).toBeTruthy();
  });

  it("names the application, not the chat, when a block refuses it", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "blocked" }), { status: 403 }),
    );
    renderPanel();
    fireEvent.change(screen.getByLabelText("Pourquoi toi ?"), { target: { value: "Me" } });
    fireEvent.click(screen.getByRole("button", { name: "Candidater" }));
    expect(await screen.findByText("Un blocage empêche cette candidature.")).toBeTruthy();
  });
});

describe("GitHub repository check", () => {
  it("matches the API rule", () => {
    expect(GITHUB_REPO_RE.test("https://github.com/allaboard/web")).toBe(true);
    expect(GITHUB_REPO_RE.test("https://github.com/allaboard/web/")).toBe(true);
    expect(GITHUB_REPO_RE.test("https://gitlab.com/allaboard/web")).toBe(false);
    expect(GITHUB_REPO_RE.test("https://github.com/allaboard")).toBe(false);
  });
});
