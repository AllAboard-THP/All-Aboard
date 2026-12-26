import type { OwnedProjectSpot, ProjectSpot } from "@allaboard/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ProjectAnswersSeen } from "@/components/features/project-answers-seen";
import { ProjectApplicationAnswer } from "@/components/features/project-application-answer";
import { ProjectApplicationWithdraw } from "@/components/features/project-application-withdraw";
import { ProjectApplyDialog } from "@/components/features/project-apply-dialog";
import { ProjectConfirmButton } from "@/components/features/project-confirm-button";
import { ProjectSpotDialog } from "@/components/features/project-spot-dialog";
import { ProjectSpotStatusButton } from "@/components/features/project-spot-status-button";
import { ApiRequestError } from "@/lib/map-api-error";
import { renderWithI18n } from "./i18n-test-utils";

const client = vi.hoisted(() => ({
  answerProjectApplication: vi.fn(),
  applyToProjectSpot: vi.fn(),
  confirmContributor: vi.fn(),
  createProjectSpot: vi.fn(),
  markProjectAnswersSeen: vi.fn(),
  updateProjectSpot: vi.fn(),
  withdrawProjectApplication: vi.fn(),
}));
const router = { push: vi.fn(), refresh: vi.fn() };

vi.mock("@/lib/project-client", () => client);
vi.mock("@/lib/chat-client", () => ({ createConversation: vi.fn() }));
vi.mock("@/i18n/navigation", () => ({ useRouter: () => router }));

function show(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  renderWithI18n(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>, {
    locale: "en",
  });
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const disabled = (name: string) =>
  (screen.getByRole("button", { name }) as HTMLButtonElement).disabled;

const SKILLS = ["Figma", "CSS", "HTML", "SQL", "Go", "Rust"].map((label) => ({
  id: label.toLowerCase(),
  slug: label.toLowerCase(),
  label,
  active: true,
}));
const spot: ProjectSpot = {
  id: "s-1",
  title: "Design",
  description: "Draw the home page.",
  skills: [SKILLS[0]!],
  openedAt: "2026-12-26T10:00:00.000Z",
};
const owned: OwnedProjectSpot = { ...spot, state: "open", applications: [] };
const application = {
  id: "a-1",
  applicant: { id: "u-2", displayName: "Carol P." },
  message: "I draw interfaces.",
  appliedAt: "2026-12-26T10:00:00.000Z",
};

beforeEach(() => {
  for (const fn of [...Object.values(client), router.push, router.refresh]) fn.mockReset();
  for (const fn of Object.values(client)) fn.mockResolvedValue({ items: [] });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ProjectSpotDialog", () => {
  it("opens a spot with 5 skills at most", async () => {
    show(<ProjectSpotDialog projectId="p-1" skills={SKILLS} />);
    click("Open a spot");
    expect(disabled("Open the spot")).toBe(true);
    type("Title", "  Design  ");
    type("What there is to do", "Draw the home page.");
    for (const skill of SKILLS.slice(0, 5)) click(skill.label);
    expect(disabled("Rust")).toBe(true);
    // A ticked one can still be taken off.
    click("Go");
    expect(disabled("Rust")).toBe(false);
    click("Open the spot");
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(client.createProjectSpot).toHaveBeenCalledWith("p-1", {
      title: "Design",
      description: "Draw the home page.",
      skillIds: ["figma", "css", "html", "sql"],
    });
    expect(screen.queryByTestId("project-spot-dialog")).toBeNull();
  });

  it("edits a spot, and keeps the text when it is refused", async () => {
    client.updateProjectSpot.mockRejectedValue(new ApiRequestError(422, "content_rejected"));
    show(<ProjectSpotDialog projectId="p-1" skills={SKILLS} spot={owned} />);
    click("Edit");
    type("Title", "Something rude");
    click("Save");
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Moderation refused this text. Rephrase it.",
    );
    expect(client.updateProjectSpot).toHaveBeenCalledWith("p-1", "s-1", {
      title: "Something rude",
      description: "Draw the home page.",
      skillIds: ["figma"],
    });
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Something rude");
  });
});

describe("ProjectSpotStatusButton", () => {
  it("asks before turning people away, not otherwise", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    show(
      <ProjectSpotStatusButton
        projectId="p-1"
        spot={{ ...owned, applications: [application] }}
        status="closed"
      />,
    );
    click("Close");
    expect(confirm.mock.calls[0]![0]).toMatch(/The pending application will be closed/);
    expect(client.updateProjectSpot).not.toHaveBeenCalled();
    cleanup();
    show(<ProjectSpotStatusButton projectId="p-1" spot={owned} status="closed" />);
    click("Close");
    await waitFor(() =>
      expect(client.updateProjectSpot).toHaveBeenCalledWith("p-1", "s-1", { status: "closed" }),
    );
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it("says why it cannot open again", async () => {
    client.updateProjectSpot.mockRejectedValue(new ApiRequestError(429, "rate_limited"));
    show(
      <ProjectSpotStatusButton
        projectId="p-1"
        spot={{ ...owned, state: "expired" }}
        status="open"
      />,
    );
    click("Open again for 30 days");
    expect((await screen.findByRole("alert")).textContent).toMatch(/opened 10 spots/);
  });
});

describe("ProjectApplyDialog", () => {
  const dialog = (hasVoted = false) =>
    show(<ProjectApplyDialog projectId="p-1" spot={spot} ownerName="Alice M." hasVoted={hasVoted} />);

  it("says what being accepted makes public, then sends", async () => {
    dialog(true);
    click("Apply to the spot “Design”");
    const terms = within(screen.getByTestId("project-apply-terms"));
    expect(terms.getByText(/you join the team at once/)).toBeTruthy();
    expect(terms.getByText(/once Alice M. confirms your contribution/)).toBeTruthy();
    expect(terms.getByText(/cannot be erased/)).toBeTruthy();
    expect(terms.getByText(/your \+1 to this project is withdrawn/)).toBeTruthy();
    type("Your message to Alice M.", "Too short");
    expect(disabled("Send my application")).toBe(true);
    type("Your message to Alice M.", " I draw interfaces. ");
    click("Send my application");
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(client.applyToProjectSpot).toHaveBeenCalledWith("p-1", "s-1", "I draw interfaces.");
  });

  it.each([
    [409, "spot_not_open", /no longer open/],
    [409, "already_invited", /You are invited to join this project/],
    [429, "rate_limited", /10 applications in 24 hours/],
    [503, "database_unavailable", /unavailable/],
  ])("explains %i %s", async (status, code, text) => {
    client.applyToProjectSpot.mockRejectedValue(new ApiRequestError(status, code));
    dialog();
    click(/^Apply/);
    expect(screen.queryByText(/your \+1/)).toBeNull();
    type(/Your message/, "I draw interfaces.");
    click("Send my application");
    expect((await screen.findByRole("alert")).textContent).toMatch(text);
  });
});

describe("answers", () => {
  it("accepts once confirmed, declines at once", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    show(<ProjectApplicationAnswer projectId="p-1" application={application} />);
    click("Accept the application of Carol P.");
    expect(client.answerProjectApplication).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    click("Accept the application of Carol P.");
    await waitFor(() =>
      expect(client.answerProjectApplication).toHaveBeenCalledWith("p-1", "a-1", "accepted"),
    );
    await waitFor(() => expect(disabled("Do not select Carol P.")).toBe(false));
    client.answerProjectApplication.mockRejectedValue(new ApiRequestError(409, "team_full"));
    click("Do not select Carol P.");
    expect((await screen.findByRole("alert")).textContent).toMatch(/team is full/);
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it("the member withdraws, and the answers read leave the count", async () => {
    show(<ProjectApplicationWithdraw projectId="p-1" spotId="s-1" spotTitle="Design" />);
    click(/^Withdraw/);
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
    expect(client.withdrawProjectApplication).toHaveBeenCalledWith("p-1", "s-1");
    show(<ProjectAnswersSeen />);
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(2));
    expect(client.markProjectAnswersSeen).toHaveBeenCalledTimes(1);
  });

  it("the owner confirms a contribution, once warned that it is for good", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    show(<ProjectConfirmButton projectId="p-1" userId="u-2" name="Carol P." />);
    click("Confirm that Carol P. has contributed");
    await waitFor(() => expect(client.confirmContributor).toHaveBeenCalledWith("p-1", "u-2"));
    expect(confirm.mock.calls[0]![0]).toMatch(/You cannot undo this/);
  });
});
