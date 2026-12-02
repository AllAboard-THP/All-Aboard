import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";

import type {
  MemberSigningSummary,
  PrepareMemberOperationResponse,
} from "@allaboard/types";
import { MemberSigningPrompt } from "@/components/features/member-signing-prompt";
import { msUntilRefresh } from "@/lib/member-signing-client";
import { renderWithI18n } from "./i18n-test-utils";

const fetchMemberSigningSummary = vi.fn();
const prepareMemberOperation = vi.fn();
const signMemberOperation = vi.fn();

vi.mock("@/lib/member-signing-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/member-signing-client")>()),
  fetchMemberSigningSummary: (...args: unknown[]) => fetchMemberSigningSummary(...args),
  prepareMemberOperation: (...args: unknown[]) => prepareMemberOperation(...args),
  signMemberOperation: (...args: unknown[]) => signMemberOperation(...args),
}));

const summary = (patch: Partial<MemberSigningSummary>): MemberSigningSummary => ({
  enabled: true,
  pending: 0,
  submitted: 0,
  confirmed: 0,
  failed: 0,
  ...patch,
});

const READY: PrepareMemberOperationResponse = {
  status: "ready",
  pending: 3,
  operation: {
    id: "8a0d2b55-6f43-4c1b-9d8e-1c2f0a3b4c5d",
    userOpHash: `0x${"ab".repeat(32)}`,
    challenge: "q6urq6urq6urq6urq6urq6urq6urq6urq6urq6urq6s",
    validUntil: new Date(Date.now() + 10 * 60_000).toISOString(),
    count: 3,
  },
  webauthn: {
    rpId: "localhost",
    allowCredentials: [{ id: "cred" }],
    userVerification: "required",
  },
};

function renderPrompt() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return renderWithI18n(
    <QueryClientProvider client={queryClient}>
      <MemberSigningPrompt />
    </QueryClientProvider>,
    { locale: "en" },
  );
}

describe("MemberSigningPrompt", () => {
  beforeEach(() => {
    fetchMemberSigningSummary.mockReset();
    prepareMemberOperation.mockReset();
    signMemberOperation.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("shows nothing while signing is off or nothing is pending", async () => {
    fetchMemberSigningSummary.mockResolvedValue(summary({ enabled: false, pending: 2 }));
    renderPrompt();
    await waitFor(() => expect(fetchMemberSigningSummary).toHaveBeenCalled());
    expect(screen.queryByTestId("member-signing-prompt")).toBeNull();
    expect(prepareMemberOperation).not.toHaveBeenCalled();
  });

  it("prepares before the click, then signs every pending row in one prompt", async () => {
    fetchMemberSigningSummary
      .mockResolvedValueOnce(summary({ pending: 3 }))
      .mockResolvedValue(summary({ submitted: 3 }));
    prepareMemberOperation.mockResolvedValue(READY);
    signMemberOperation.mockResolvedValue({ status: "submitted", userOpHash: READY.operation.userOpHash, count: 3 });
    renderPrompt();

    expect((await screen.findByTestId("member-signing-pending")).textContent).toContain(
      "3 validations are not signed on Intuition yet",
    );
    const button = await screen.findByText("Sign 3 on Intuition");
    expect(prepareMemberOperation).toHaveBeenCalledTimes(1);

    fireEvent.click(button);
    // Straight from the click handler, with the operation prepared beforehand (Safari).
    expect(signMemberOperation).toHaveBeenCalledWith(READY);
    expect(
      (await screen.findByTestId("member-signing-submitted")).textContent,
    ).toContain("3 signatures are being recorded");
  });

  it("keeps the rows 'not signed yet' when the prompt is cancelled", async () => {
    fetchMemberSigningSummary.mockResolvedValue(summary({ pending: 1 }));
    prepareMemberOperation.mockResolvedValue({ ...READY, pending: 1, operation: { ...READY.operation, count: 1 } });
    signMemberOperation.mockRejectedValue(Object.assign(new Error("cancelled"), { name: "NotAllowedError" }));
    renderPrompt();

    fireEvent.click(await screen.findByText("Sign on Intuition"));
    await waitFor(() => expect(signMemberOperation).toHaveBeenCalledTimes(1));
    await screen.findByText("Sign on Intuition");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByTestId("member-signing-pending").textContent).toContain("1 validation is not signed");
  });

  it("explains when the terms are not on-chain yet or a passkey is missing", async () => {
    fetchMemberSigningSummary.mockResolvedValue(summary({ pending: 1 }));
    prepareMemberOperation.mockResolvedValue({ status: "needs_passkey", pending: 1 });
    renderPrompt();
    await screen.findByTestId("member-signing-needs-passkey");
    expect(screen.queryByTestId("member-signing-sign")).toBeNull();
  });

  it("rebuilds the operation a minute before its sponsorship ends", () => {
    const now = Date.parse("2026-12-02T10:00:00.000Z");
    expect(msUntilRefresh("2026-12-02T10:10:00.000Z", now)).toBe(9 * 60_000);
    expect(msUntilRefresh("2026-12-02T10:00:30.000Z", now)).toBe(0);
  });
});
