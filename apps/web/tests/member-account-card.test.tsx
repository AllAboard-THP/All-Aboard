import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";

import type { MemberAccountResponse } from "@allaboard/types";
import { MemberAccountCard } from "@/components/features/member-account-card";
import { shortAddress } from "@/lib/member-account-client";
import { renderWithI18n } from "./i18n-test-utils";

const fetchMemberAccount = vi.fn();
const addPasskeyToAccount = vi.fn();

vi.mock("@/lib/member-account-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/member-account-client")>()),
  fetchMemberAccount: (...args: unknown[]) => fetchMemberAccount(...args),
}));

vi.mock("@/lib/member-signing-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/member-signing-client")>()),
  fetchMemberSigningSummary: async () => ({
    enabled: false,
    pending: 0,
    submitted: 0,
    confirmed: 0,
    failed: 0,
  }),
  fetchSessionKeys: async () => ({ items: [] }),
}));

vi.mock("@/lib/passkey-auth", () => ({
  addPasskeyToAccount: (...args: unknown[]) => addPasskeyToAccount(...args),
  fetchPasskeyRegistrationOptions: vi.fn(async () => ({ challenge: "abc" })),
  registerPasskeyWithOptions: vi.fn(),
}));

const ADDRESS = "0xa1C45198aa0BcA7bd41904d33Cfba1d4dB91B3A9";
const OLD = "0x6fF029672704cb6215e5D57a597d57bD29227044";
const TX = `0x${"ab".repeat(32)}`;

function renderCard() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return renderWithI18n(
    <QueryClientProvider client={queryClient}>
      <MemberAccountCard />
    </QueryClientProvider>,
  );
}

describe("MemberAccountCard", () => {
  beforeEach(() => {
    fetchMemberAccount.mockReset();
    addPasskeyToAccount.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("asks for a passkey when the member cannot sign yet", async () => {
    fetchMemberAccount
      .mockResolvedValueOnce({ status: "needs_passkey", previousAccounts: [] } satisfies MemberAccountResponse)
      .mockResolvedValue({
        status: "ready",
        account: { address: ADDRESS, createdAt: "2026-12-02T08:00:00.000Z" },
        previousAccounts: [],
      } satisfies MemberAccountResponse);
    addPasskeyToAccount.mockResolvedValue(undefined);
    renderCard();

    fireEvent.click(await screen.findByTestId("member-account-add-passkey"));
    await waitFor(() => expect(addPasskeyToAccount).toHaveBeenCalledTimes(1));
    await screen.findByTestId("member-account-ready");
    expect(screen.getByTestId("member-account-link").textContent).toContain(
      "Liaison à votre profil en cours",
    );
  });

  it("shows the address, the profile link and previous accounts, never a balance", async () => {
    fetchMemberAccount.mockResolvedValue({
      status: "ready",
      account: {
        address: ADDRESS,
        linkTripleId: `0x${"01".repeat(32)}`,
        linkTxHash: TX,
        linkedAt: "2026-12-02T08:01:00.000Z",
        createdAt: "2026-12-02T08:00:00.000Z",
      },
      previousAccounts: [{ address: OLD, createdAt: "2026-11-01T08:00:00.000Z" }],
    } satisfies MemberAccountResponse);
    renderCard();

    const addressLink = await screen.findByTitle(ADDRESS);
    expect(addressLink.getAttribute("href")).toBe(
      `https://testnet.explorer.intuition.systems/address/${ADDRESS}`,
    );
    expect(addressLink.textContent).toBe(shortAddress(ADDRESS));
    const linked = screen.getByText("Relié à votre profil");
    expect(linked.getAttribute("href")).toBe(`https://testnet.explorer.intuition.systems/tx/${TX}`);
    expect(screen.getByTestId("member-account-previous").textContent).toContain(shortAddress(OLD));
    expect(screen.getByTestId("member-account-card").textContent).not.toMatch(/TRUST/);
  });
});
