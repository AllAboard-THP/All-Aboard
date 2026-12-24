import type { ProjectVoteResponse } from "@allaboard/types";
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
};

function renderPanel(
  props: { voted?: boolean; isOwner?: boolean; isContributor?: boolean; signedIn?: boolean } = {},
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
