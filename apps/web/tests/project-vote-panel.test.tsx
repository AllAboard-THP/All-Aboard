import type { ProjectContributor, ProjectProof, ProjectVoteResponse } from "@allaboard/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ProjectVotePanel } from "@/components/features/project-vote-panel";
import { MEMBER_SIGNING_QUERY_KEY } from "@/lib/member-signing-client";
import { renderWithI18n } from "./i18n-test-utils";

const voteForProject = vi.fn();
const withdrawProjectVote = vi.fn();

vi.mock("@/lib/project-client", () => ({
  voteForProject: (...args: unknown[]) => voteForProject(...args),
  withdrawProjectVote: (...args: unknown[]) => withdrawProjectVote(...args),
}));

vi.mock("@/components/features/member-signing-prompt", () => ({
  MemberSigningPrompt: () => <div data-testid="member-signing-prompt" />,
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

const voted: ProjectVoteResponse = {
  voteCount: 1,
  viewerHasVoted: true,
  skillVouches: [],
  viewerVouchedSkillIds: [],
  viewerVoteMissingIds: [],
};

function renderPanel(
  props: {
    voted?: boolean;
    isOwner?: boolean;
    isContributor?: boolean;
    signedIn?: boolean;
    team?: ProjectContributor[];
    proof?: ProjectProof;
    missing?: string[];
  } = {},
) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  renderWithI18n(
    <QueryClientProvider client={queryClient}>
      <ProjectVotePanel
        projectId="p-1"
        skills={[]}
        initialCount={props.voted ? 1 : 0}
        initialVoted={props.voted ?? false}
        initialVouches={[]}
        initialViewerSkillIds={[]}
        isOwner={props.isOwner ?? false}
        isContributor={props.isContributor ?? false}
        signedIn={props.signedIn ?? true}
        team={props.team}
        proof={props.proof}
        initialMissingIds={props.missing}
      />
    </QueryClientProvider>,
    { locale: "en" },
  );
  return { invalidate };
}

describe("ProjectVotePanel on-chain (ADR 0011 §2c)", () => {
  beforeEach(() => {
    voteForProject.mockReset().mockResolvedValue(voted);
    withdrawProjectVote.mockReset().mockResolvedValue(undefined);
  });
  afterEach(cleanup);

  it("keeps the signing prompt after a withdrawal, which queues a redeem to sign", async () => {
    const { invalidate } = renderPanel({ voted: true });
    fireEvent.click(screen.getByRole("button", { name: "Withdraw my +1" }));
    await screen.findByRole("button", { name: "+1" });
    expect(withdrawProjectVote).toHaveBeenCalledWith("p-1");
    expect(screen.getByTestId("member-signing-prompt")).toBeTruthy();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: MEMBER_SIGNING_QUERY_KEY });
  });

  it("asks for the deposit to sign after a +1", async () => {
    const { invalidate } = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "+1" }));
    await screen.findByRole("button", { name: "Withdraw my +1" });
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: MEMBER_SIGNING_QUERY_KEY }),
    );
  });

  it("gives a co-contributor no +1, but the withdrawal still to confirm", () => {
    renderPanel({ isContributor: true });
    expect(screen.queryByTestId("project-vote-button")).toBeNull();
    expect(screen.getByTestId("member-signing-prompt")).toBeTruthy();
  });

  it("shows no signing prompt to the owner or logged out", () => {
    renderPanel({ isOwner: true });
    expect(screen.queryByTestId("member-signing-prompt")).toBeNull();
    cleanup();
    renderPanel({ signedIn: false });
    expect(screen.queryByTestId("member-signing-prompt")).toBeNull();
  });
});

describe("ProjectVotePanel for a team (projects.md, slice 10)", () => {
  const team = [
    { id: "a", displayName: "Alice" },
    { id: "b", displayName: "Bob" },
    { id: "c", displayName: "Carol" },
  ];

  beforeEach(() => {
    voteForProject.mockReset().mockResolvedValue(voted);
    withdrawProjectVote.mockReset().mockResolvedValue(undefined);
  });
  afterEach(cleanup);

  it("names who a +1 supports, only when there are several", () => {
    renderPanel({ team });
    expect(screen.getByTestId("project-vote-team").textContent).toBe(
      "Your +1 supports the whole team: Alice, Bob, and Carol",
    );
    cleanup();
    renderPanel({ team: team.slice(0, 1) });
    expect(screen.queryByTestId("project-vote-team")).toBeNull();
    cleanup();
    renderPanel({ team, isContributor: true });
    expect(screen.queryByTestId("project-vote-team")).toBeNull();
  });

  it("offers to include who joined after the +1", async () => {
    renderPanel({ team, voted: true, missing: ["b"] });
    expect(screen.queryByTestId("project-vote-team")).toBeNull();
    expect(screen.getByTestId("project-vote-missing").textContent).toContain(
      "does not support Bob yet",
    );
    fireEvent.click(screen.getByRole("button", { name: "Include Bob" }));
    await screen.findByTestId("project-vote-team");
    expect(voteForProject).toHaveBeenCalledWith("p-1", { includeTeam: true });
    expect(screen.queryByTestId("project-vote-missing")).toBeNull();
  });

  it("has nobody left to include once the +1 is withdrawn", async () => {
    renderPanel({ team, voted: true, missing: ["b", "c"] });
    expect(screen.getByRole("button", { name: "Include them" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Withdraw my +1" }));
    await screen.findByRole("button", { name: "+1" });
    expect(screen.queryByTestId("project-vote-missing")).toBeNull();
    // The next +1 supports the team as it is.
    expect(screen.getByTestId("project-vote-team")).toBeTruthy();
  });

  it("reads an older API, which does not say who is missing", async () => {
    const { viewerVoteMissingIds: _dropped, ...older } = voted;
    void _dropped;
    voteForProject.mockResolvedValue(older);
    renderPanel({ team });
    fireEvent.click(screen.getByRole("button", { name: "+1" }));
    await screen.findByRole("button", { name: "Withdraw my +1" });
    expect(screen.queryByTestId("project-vote-missing")).toBeNull();
  });

  it("links each person's own claim once a co-contributor has one (slice 11)", () => {
    const proofOf = (digit: string): ProjectProof => ({
      network: "intuition-testnet",
      claimTripleId: `0x${digit.repeat(64)}`,
      txHash: `0x${digit.repeat(64)}`,
      publishedAt: "2026-12-25T10:00:00.000Z",
    });
    // Carol joined after the last +1: she has no claim yet.
    renderPanel({ proof: proofOf("a"), team: [team[0]!, { ...team[1]!, proof: proofOf("b") }, team[2]!] });
    const links = [...screen.getByTestId("project-team-proofs").querySelectorAll("a")];
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Alice ↗", `https://testnet.explorer.intuition.systems/tx/0x${"a".repeat(64)}`],
      ["Bob ↗", `https://testnet.explorer.intuition.systems/tx/0x${"b".repeat(64)}`],
    ]);
    expect(screen.getByRole("link", { name: "Proof of Bob’s contribution on Intuition" })).toBeTruthy();
    cleanup();
    renderPanel({ proof: proofOf("a"), team });
    expect(screen.queryByTestId("project-team-proofs")).toBeNull();
    expect(screen.getByRole("link", { name: "Project on Intuition ↗" })).toBeTruthy();
  });
});
