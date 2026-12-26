import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ProjectInvitationAnswer } from "@/components/features/project-invitation-answer";
import { ProjectInviteDialog } from "@/components/features/project-invite-dialog";
import { ProjectInviteForm } from "@/components/features/project-invite-form";
import { ProjectLeaveButton } from "@/components/features/project-leave-button";
import { ProjectMySkills } from "@/components/features/project-my-skills";
import { ProjectNames } from "@/components/features/project-names";
import { ProjectTeamRemoveButton } from "@/components/features/project-team-remove-button";
import { ApiRequestError } from "@/lib/map-api-error";
import { MEMBER_SIGNING_QUERY_KEY } from "@/lib/member-signing-client";
import { renderWithI18n } from "./i18n-test-utils";

const inviteContributor = vi.fn();
const updateMyContribution = vi.fn();
const removeContributor = vi.fn();
const push = vi.fn();
const refresh = vi.fn();

vi.mock("@/lib/project-client", () => ({
  inviteContributor: (...args: unknown[]) => inviteContributor(...args),
  updateMyContribution: (...args: unknown[]) => updateMyContribution(...args),
  removeContributor: (...args: unknown[]) => removeContributor(...args),
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => ({ push, refresh }),
}));

function show(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  renderWithI18n(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>, {
    locale: "en",
  });
  return { invalidate };
}

const refusal = (status: number, code: string) => new ApiRequestError(status, code);

beforeEach(() => {
  for (const fn of [inviteContributor, updateMyContribution, removeContributor]) {
    fn.mockReset().mockResolvedValue(undefined);
  }
  updateMyContribution.mockResolvedValue({ item: {} });
  push.mockReset();
  refresh.mockReset();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ProjectInvitationAnswer", () => {
  it("accepts in place when there is no +1 to withdraw", async () => {
    show(<ProjectInvitationAnswer projectId="p-1" skills={[]} hasVoted={false} />);
    expect(screen.queryByText(/You gave this project a \+1/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(updateMyContribution).toHaveBeenCalledWith("p-1", { status: "accepted" });
    expect(push).not.toHaveBeenCalled();
  });

  it("says the +1 will go, then leads to the page that takes the deposit back", async () => {
    const { invalidate } = show(<ProjectInvitationAnswer projectId="p-1" skills={[]} hasVoted />);
    expect(screen.getByText(/It will be withdrawn if you accept/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/projects/p-1"));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: MEMBER_SIGNING_QUERY_KEY });
  });

  it.each([
    ["not_connected", false, "/projects/p-1?joined=1"],
    ["not_connected", true, "/projects/p-1?joined=1"],
    ["pending", true, "/projects/p-1"],
    ["pending", false, null],
  ] as const)("GitHub %s, +1 %s: leads to %s", async (status, hasVoted, path) => {
    updateMyContribution.mockResolvedValue({ item: { repoCheck: { status } } });
    show(<ProjectInvitationAnswer projectId="p-1" skills={[]} hasVoted={hasVoted} />);
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(push.mock.calls).toEqual(path ? [[path]] : []);
  });

  it("declines, and explains an invitation cancelled meanwhile", async () => {
    updateMyContribution.mockRejectedValue(refusal(409, "invitation_not_pending"));
    show(<ProjectInvitationAnswer projectId="p-1" skills={[]} hasVoted />);
    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    expect((await screen.findByRole("alert")).textContent).toBe("This invitation is no longer valid.");
    expect(updateMyContribution).toHaveBeenCalledWith("p-1", { status: "declined" });
    expect(push).not.toHaveBeenCalled();
  });
});

const SKILLS = [
  { id: "s-1", slug: "typescript", label: "TypeScript", active: true },
  { id: "s-2", slug: "design", label: "Design", active: true },
];
const pressed = (name: string) =>
  screen.getByRole("button", { name }).getAttribute("aria-pressed");

describe("the skills a co-contributor worked with", () => {
  it("are ticked before accepting, and sent with the answer", async () => {
    show(<ProjectInvitationAnswer projectId="p-1" skills={SKILLS} hasVoted={false} />);
    fireEvent.click(screen.getByRole("button", { name: "TypeScript" }));
    fireEvent.click(screen.getByRole("button", { name: "Design" }));
    fireEvent.click(screen.getByRole("button", { name: "Design" }));
    expect([pressed("TypeScript"), pressed("Design")]).toEqual(["true", "false"]);
    expect(updateMyContribution).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() =>
      expect(updateMyContribution).toHaveBeenCalledWith("p-1", {
        status: "accepted",
        skillIds: ["s-1"],
      }),
    );
  });

  it("do not go with a refusal", async () => {
    show(<ProjectInvitationAnswer projectId="p-1" skills={SKILLS} hasVoted={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Design" }));
    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    await waitFor(() =>
      expect(updateMyContribution).toHaveBeenCalledWith("p-1", { status: "declined" }),
    );
  });

  it("are saved on each click once on the team, and shown as saved when refused", async () => {
    show(<ProjectMySkills projectId="p-1" skills={SKILLS} initial={["s-1"]} />);
    fireEvent.click(screen.getByRole("button", { name: "Design" }));
    await waitFor(() =>
      expect(updateMyContribution).toHaveBeenCalledWith("p-1", { skillIds: ["s-1", "s-2"] }),
    );
    await waitFor(() => expect(pressed("Design")).toBe("true"));

    updateMyContribution.mockRejectedValueOnce(refusal(409, "not_contributor"));
    fireEvent.click(screen.getByRole("button", { name: "TypeScript" }));
    expect((await screen.findByRole("alert")).textContent).toBe("You are not on this project’s team.");
    expect([pressed("TypeScript"), pressed("Design")]).toEqual(["true", "true"]);
  });
});

describe("inviting", () => {
  const bob = { id: "u-2", name: "Bob", conversationId: "c-9" };

  it("invites someone from the conversations, then offers to write to them", async () => {
    show(<ProjectInviteForm projectId="p-1" candidates={[bob]} />);
    const submit = screen.getByRole("button", { name: "Invite" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Member"), { target: { value: "u-2" } });
    fireEvent.click(submit);
    expect((await screen.findByTestId("project-invite-sent")).textContent).toContain("Bob");
    expect(inviteContributor).toHaveBeenCalledWith("p-1", "u-2");
    expect(screen.getByRole("link", { name: "Write to Bob" }).getAttribute("href")).toBe(
      "/messages/c-9",
    );
    expect(refresh).toHaveBeenCalled();
  });

  it("explains the way when no conversation can be used", () => {
    show(<ProjectInviteForm projectId="p-1" candidates={[]} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(/invite them from their profile/)).toBeTruthy();
  });

  it("invites from a profile, with the words of an invitation for the limits", async () => {
    inviteContributor.mockRejectedValueOnce(refusal(429, "rate_limited"));
    show(
      <ProjectInviteDialog
        member={{ id: "u-2", name: "Bob" }}
        projects={[
          { id: "p-1", title: "Bike map" },
          { id: "p-2", title: "Chat bot" },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Invite to a project" }));
    fireEvent.change(screen.getByLabelText("Project"), { target: { value: "p-2" } });
    fireEvent.click(screen.getByRole("button", { name: "Invite" }));
    // The generic text of this code speaks of +1s.
    expect((await screen.findByRole("alert")).textContent).toContain("10 invitations in 24 hours");
    fireEvent.click(screen.getByRole("button", { name: "Invite" }));
    expect(await screen.findByText("Invitation sent to Bob")).toBeTruthy();
    expect(inviteContributor).toHaveBeenLastCalledWith("p-2", "u-2");
  });
});

describe("leaving the team", () => {
  it("asks before leaving or removing, not before cancelling an invitation", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    show(
      <>
        <ProjectLeaveButton projectId="p-1" />
        <ProjectTeamRemoveButton projectId="p-1" userId="u-2" name="Bob" invitation={false} />
        <ProjectTeamRemoveButton projectId="p-1" userId="u-3" name="Carol" invitation />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Leave the project" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove Bob from the team" }));
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(updateMyContribution).not.toHaveBeenCalled();
    expect(removeContributor).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancel the invitation of Carol" }));
    await waitFor(() => expect(removeContributor).toHaveBeenCalledWith("p-1", "u-3"));
    expect(confirm).toHaveBeenCalledTimes(2);
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Leave the project" }));
    await waitFor(() => expect(updateMyContribution).toHaveBeenCalledWith("p-1", { status: "left" }));
  });
});

describe("ProjectNames", () => {
  it("joins the names in the reader's language, each with its link", () => {
    const people = [
      { id: "b", displayName: "Bob" },
      { id: "c", displayName: "Carol" },
      { id: "d", displayName: "Dan" },
    ];
    show(<p data-testid="names"><ProjectNames people={people} locale="fr" /></p>);
    expect(screen.getByTestId("names").textContent).toBe("Bob, Carol et Dan");
    expect(screen.getByRole("link", { name: "Carol" }).getAttribute("href")).toBe("/users/c");
  });

  it("adds a note after a name, outside its link", () => {
    const people = [
      { id: "b", displayName: "Bob" },
      { id: "c", displayName: "Carol" },
    ];
    show(
      <p data-testid="names">
        <ProjectNames people={people} locale="en" note={({ id }) => (id === "b" ? "12" : null)} />
      </p>,
    );
    expect(screen.getByTestId("names").textContent).toBe("Bob (12) and Carol");
    expect(screen.getByRole("link", { name: "Bob" })).toBeTruthy();
  });
});
