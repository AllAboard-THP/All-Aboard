import type { ResourceVotesResponse } from "@allaboard/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ResourceVotePanel } from "@/components/features/resource-vote-panel";
import { renderWithI18n } from "./i18n-test-utils";

const castResourceVote = vi.fn();
const withdrawResourceVote = vi.fn();

vi.mock("@/lib/resource-vote-client", () => ({
  castResourceVote: (...args: unknown[]) => castResourceVote(...args),
  withdrawResourceVote: (...args: unknown[]) => withdrawResourceVote(...args),
}));

vi.mock("@/components/features/member-signing-prompt", () => ({
  MemberSigningPrompt: () => <div data-testid="member-signing-prompt" />,
}));

const TX = `0x${"ab".repeat(32)}`;

const base: ResourceVotesResponse = {
  up: 0,
  down: 0,
  downReasons: { outdated: 0, incorrect: 0, off_topic: 0, low_quality: 0 },
  viewer: { canVote: true },
};

function renderPanel(initial: ResourceVotesResponse) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  renderWithI18n(
    <QueryClientProvider client={queryClient}>
      <ResourceVotePanel resourceId="r-1" initial={initial} />
    </QueryClientProvider>,
    { locale: "en" },
  );
  return { invalidate };
}

describe("ResourceVotePanel on-chain (#216)", () => {
  beforeEach(() => {
    castResourceVote.mockReset();
    withdrawResourceVote.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("links the voter's confirmed vote and the resource's terms", () => {
    renderPanel({
      ...base,
      up: 1,
      proof: {
        network: "intuition-testnet",
        claimTripleId: "0x01",
        againstTripleId: "0x02",
        authorshipTripleId: "0x03",
        txHash: TX,
        publishedAt: "2026-12-18T10:00:00.000Z",
      },
      viewer: {
        canVote: true,
        vote: {
          value: 1,
          updatedAt: "2026-12-18T10:00:00.000Z",
          signature: { status: "confirmed", account: "0x313E315DBc729a264Ca10231C39113e2dFe200BD", txHash: TX },
        },
      },
    });

    const vote = screen.getByTestId("resource-vote-proof");
    expect(vote.getAttribute("href")).toBe(`https://testnet.explorer.intuition.systems/tx/${TX}`);
    expect(vote.textContent).toBe("Your vote on Intuition ↗");
    const proof = screen.getByTestId("resource-votes-proof");
    expect(proof.textContent).toContain("deposit from the voter’s own account");
    expect(proof.querySelector("a")?.getAttribute("href")).toBe(
      `https://testnet.explorer.intuition.systems/tx/${TX}`,
    );
  });

  it("shows no vote link while the vote is not on-chain yet, and the prompt to confirm it", () => {
    renderPanel({
      ...base,
      up: 1,
      viewer: {
        canVote: true,
        vote: { value: 1, updatedAt: "2026-12-18T10:00:00.000Z", signature: { status: "pending" } },
      },
    });
    expect(screen.queryByTestId("resource-vote-proof")).toBeNull();
    expect(screen.queryByTestId("resource-votes-proof")).toBeNull();
    expect(screen.getByTestId("member-signing-prompt")).toBeTruthy();
  });

  it("shows no signing prompt to someone who cannot vote", () => {
    renderPanel({ ...base, viewer: { canVote: false, blocker: "anonymous" } });
    expect(screen.queryByTestId("member-signing-prompt")).toBeNull();
  });

  it("asks the signing prompt to refresh after a vote and after a withdrawal", async () => {
    castResourceVote.mockResolvedValue({
      ...base,
      up: 1,
      viewer: { canVote: true, vote: { value: 1, updatedAt: "2026-12-18T10:00:00.000Z" } },
    });
    withdrawResourceVote.mockResolvedValue(undefined);
    const { invalidate } = renderPanel(base);

    fireEvent.click(screen.getByTestId("resource-vote-up"));
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["member-signing"] }),
    );
    invalidate.mockClear();
    fireEvent.click(await screen.findByTestId("resource-vote-withdraw"));
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["member-signing"] }),
    );
  });
});
