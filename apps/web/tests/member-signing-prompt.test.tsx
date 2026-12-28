import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";

import type {
  MemberSessionKeyListResponse,
  MemberSigningSummary,
  PrepareMemberOperationResponse,
} from "@allaboard/types";
import { MemberSigningPrompt, WAITING_RETRY_MS } from "@/components/features/member-signing-prompt";
import type { DeviceKey } from "@/lib/device-key";
import { ApiRequestError } from "@/lib/map-api-error";
import { MEMBER_SIGNING_QUERY_KEY, msUntilRefresh } from "@/lib/member-signing-client";
import { renderWithI18n } from "./i18n-test-utils";

const fetchMemberSigningSummary = vi.fn();
const fetchSessionKeys = vi.fn();
const draftDeviceKey = vi.fn();
const approveDeviceKey = vi.fn();
const signWithDeviceKey = vi.fn();
const prepareMemberOperation = vi.fn();
const signMemberOperation = vi.fn();
const loadDeviceKey = vi.fn();
const fetchPasskeyRegistrationOptions = vi.fn();
const registerPasskeyWithOptions = vi.fn();
const OPTIONS = { challenge: "abc", rp: { name: "All-Aboard" } };

vi.mock("@/lib/member-signing-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/member-signing-client")>()),
  fetchMemberSigningSummary: (...args: unknown[]) => fetchMemberSigningSummary(...args),
  fetchSessionKeys: (...args: unknown[]) => fetchSessionKeys(...args),
  draftDeviceKey: (...args: unknown[]) => draftDeviceKey(...args),
  approveDeviceKey: (...args: unknown[]) => approveDeviceKey(...args),
  signWithDeviceKey: (...args: unknown[]) => signWithDeviceKey(...args),
  prepareMemberOperation: (...args: unknown[]) => prepareMemberOperation(...args),
  signMemberOperation: (...args: unknown[]) => signMemberOperation(...args),
}));

vi.mock("@/lib/passkey-auth", () => ({
  fetchPasskeyRegistrationOptions: (...args: unknown[]) => fetchPasskeyRegistrationOptions(...args),
  registerPasskeyWithOptions: (...args: unknown[]) => registerPasskeyWithOptions(...args),
}));

vi.mock("@/lib/device-key", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/device-key")>()),
  loadDeviceKey: (...args: unknown[]) => loadDeviceKey(...args),
}));

const summary = (patch: Partial<MemberSigningSummary>): MemberSigningSummary => ({
  enabled: true,
  pending: 0,
  submitted: 0,
  confirmed: 0,
  failed: 0,
  ...patch,
});

const KEY: DeviceKey = {
  id: "0b1c2d3e-4f50-4617-8899-aabbccddeeff",
  address: "0x2c7536E3605D9C16a7a3D7b1898e529396a65c23",
  privateKey: "4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318",
  validUntil: "2027-01-01T00:00:00.000Z",
};

const keyList = (usable: boolean): MemberSessionKeyListResponse => ({
  items: [
    {
      id: KEY.id,
      address: KEY.address,
      status: "active",
      validUntil: KEY.validUntil,
      quota: 100,
      used: 3,
      usable,
      createdAt: "2026-12-02T08:00:00.000Z",
    },
  ],
});

const DRAFT = { privateKey: KEY.privateKey, address: KEY.address, created: { sessionKey: {}, approval: {} } };

function renderPrompt() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  renderWithI18n(
    <QueryClientProvider client={queryClient}>
      <MemberSigningPrompt />
    </QueryClientProvider>,
    { locale: "en" },
  );
  return { queryClient };
}

describe("MemberSigningPrompt", () => {
  beforeEach(() => {
    for (const fn of [
      fetchMemberSigningSummary,
      fetchSessionKeys,
      draftDeviceKey,
      approveDeviceKey,
      signWithDeviceKey,
      prepareMemberOperation,
      signMemberOperation,
      loadDeviceKey,
      fetchPasskeyRegistrationOptions,
      registerPasskeyWithOptions,
    ]) {
      fn.mockReset();
    }
    loadDeviceKey.mockResolvedValue(null);
    fetchSessionKeys.mockResolvedValue({ items: [] });
    fetchPasskeyRegistrationOptions.mockResolvedValue(OPTIONS);
  });

  afterEach(() => {
    cleanup();
  });

  it("shows nothing while signing is off", async () => {
    fetchMemberSigningSummary.mockResolvedValue(summary({ enabled: false, pending: 2 }));
    renderPrompt();
    await waitFor(() => expect(fetchMemberSigningSummary).toHaveBeenCalled());
    expect(screen.queryByTestId("member-signing-prompt")).toBeNull();
    expect(draftDeviceKey).not.toHaveBeenCalled();
  });

  it("signs with this device's key, no prompt and no button", async () => {
    loadDeviceKey.mockResolvedValue(KEY);
    fetchSessionKeys.mockResolvedValue(keyList(true));
    fetchMemberSigningSummary
      .mockResolvedValueOnce(summary({ pending: 2 }))
      .mockResolvedValue(summary({ submitted: 2 }));
    signWithDeviceKey.mockResolvedValue({ status: "signed", count: 2 });
    renderPrompt();

    await waitFor(() => expect(signWithDeviceKey).toHaveBeenCalledWith(KEY));
    expect(screen.queryByTestId("member-signing-sign")).toBeNull();
    expect(draftDeviceKey).not.toHaveBeenCalled();
    expect(approveDeviceKey).not.toHaveBeenCalled();
    expect((await screen.findByTestId("member-signing-submitted")).textContent).toContain(
      "2 confirmations are being recorded",
    );
  });

  it("signs a later action on the same page, such as a withdrawal", async () => {
    loadDeviceKey.mockResolvedValue(KEY);
    fetchSessionKeys.mockResolvedValue(keyList(true));
    fetchMemberSigningSummary
      .mockResolvedValueOnce(summary({ pending: 1 }))
      .mockResolvedValue(summary({ confirmed: 1 }));
    signWithDeviceKey.mockResolvedValue({ status: "signed", count: 1 });
    const { queryClient } = renderPrompt();
    await screen.findByTestId("member-signing-done");
    expect(signWithDeviceKey).toHaveBeenCalledTimes(1);

    // Same pending count as the first time, for a new row.
    fetchMemberSigningSummary
      .mockResolvedValueOnce(summary({ pending: 1, confirmed: 1 }))
      .mockResolvedValue(summary({ confirmed: 2 }));
    void queryClient.invalidateQueries({ queryKey: MEMBER_SIGNING_QUERY_KEY });
    await waitFor(() => expect(signWithDeviceKey).toHaveBeenCalledTimes(2));
  });

  it("one prompt approves a key for this device, then it signs", async () => {
    fetchMemberSigningSummary.mockResolvedValue(summary({ pending: 3 }));
    draftDeviceKey.mockResolvedValue(DRAFT);
    approveDeviceKey.mockImplementation(async () => {
      fetchSessionKeys.mockResolvedValue(keyList(true));
      return KEY;
    });
    signWithDeviceKey.mockResolvedValue({ status: "signed", count: 3 });
    renderPrompt();

    expect((await screen.findByTestId("member-signing-approve")).textContent).toContain("30 days");
    const button = await screen.findByText("Confirm my 3 validations");
    // The key is generated and registered before the click (Safari).
    expect(draftDeviceKey).toHaveBeenCalledTimes(1);

    fireEvent.click(button);
    // Straight from the click handler: the passkey prompt is the first thing it does.
    expect(approveDeviceKey).toHaveBeenCalledWith(DRAFT);
    await waitFor(() => expect(signWithDeviceKey).toHaveBeenCalledWith(KEY));
  });

  it("approves a new key when Safari deleted this device's key, still listed as active", async () => {
    // Safari clears script storage after 7 days without a visit: the browser
    // has no key, the API still lists the old one as usable.
    loadDeviceKey.mockResolvedValue(null);
    fetchSessionKeys.mockResolvedValue(keyList(true));
    fetchMemberSigningSummary.mockResolvedValue(summary({ pending: 1 }));
    draftDeviceKey.mockResolvedValue(DRAFT);
    renderPrompt();

    expect(await screen.findByText("Confirm my validation")).toBeTruthy();
    expect(signWithDeviceKey).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the rows 'not signed yet' when the prompt is cancelled", async () => {
    fetchMemberSigningSummary.mockResolvedValue(summary({ pending: 1 }));
    draftDeviceKey.mockResolvedValue(DRAFT);
    approveDeviceKey.mockRejectedValue(Object.assign(new Error("cancelled"), { name: "NotAllowedError" }));
    renderPrompt();

    fireEvent.click(await screen.findByText("Confirm my validation"));
    await waitFor(() => expect(approveDeviceKey).toHaveBeenCalledTimes(1));
    await screen.findByText("Confirm my validation");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(signWithDeviceKey).not.toHaveBeenCalled();
    expect(screen.getByTestId("member-signing-pending").textContent).toContain("1 validation is not confirmed");
  });

  it("falls back to the passkey for rows a device key may not sign", async () => {
    loadDeviceKey.mockResolvedValue(KEY);
    fetchSessionKeys.mockResolvedValue(keyList(true));
    fetchMemberSigningSummary.mockResolvedValue(summary({ pending: 1 }));
    signWithDeviceKey.mockResolvedValue({ status: "nothing_to_sign" });
    const ready: PrepareMemberOperationResponse = {
      status: "ready",
      signer: "passkey",
      pending: 1,
      operation: {
        id: "8a0d2b55-6f43-4c1b-9d8e-1c2f0a3b4c5d",
        userOpHash: `0x${"ab".repeat(32)}`,
        challenge: "q6urq6urq6urq6urq6urq6urq6urq6urq6urq6urq6s",
        validUntil: new Date(Date.now() + 10 * 60_000).toISOString(),
        count: 1,
      },
      webauthn: { rpId: "localhost", allowCredentials: [{ id: "cred" }], userVerification: "required" },
    };
    prepareMemberOperation.mockResolvedValue(ready);
    signMemberOperation.mockResolvedValue({ status: "submitted", userOpHash: ready.operation.userOpHash, count: 1 });
    renderPrompt();

    fireEvent.click(await screen.findByTestId("member-signing-passkey-sign"));
    expect(signMemberOperation).toHaveBeenCalledWith(ready);
  });

  it("tries again while nothing can be signed yet, then signs with the device key", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      loadDeviceKey.mockResolvedValue(KEY);
      fetchSessionKeys.mockResolvedValue(keyList(true));
      fetchMemberSigningSummary.mockResolvedValue(summary({ pending: 1 }));
      // The operator has not created the term yet: nothing to sign, for the key or the passkey.
      signWithDeviceKey
        .mockResolvedValueOnce({ status: "nothing_to_sign" })
        .mockResolvedValue({ status: "signed", count: 1 });
      prepareMemberOperation.mockResolvedValue({ status: "nothing_to_sign", pending: 1 });
      renderPrompt();

      await screen.findByTestId("member-signing-waiting");
      expect(signWithDeviceKey).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(WAITING_RETRY_MS);
      await waitFor(() => expect(signWithDeviceKey).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(screen.queryByTestId("member-signing-waiting")).toBeNull());
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks for a P-256 passkey first when the member has none", async () => {
    fetchMemberSigningSummary.mockResolvedValue(summary({ pending: 1 }));
    draftDeviceKey.mockRejectedValue(new ApiRequestError(409, "needs_passkey"));
    renderPrompt();
    await screen.findByTestId("member-signing-needs-passkey");
    expect(screen.queryByTestId("member-signing-sign")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("adds a passkey from the prompt, then offers to confirm", async () => {
    fetchMemberSigningSummary.mockResolvedValue(summary({ pending: 1 }));
    draftDeviceKey
      .mockRejectedValueOnce(new ApiRequestError(409, "needs_passkey"))
      .mockResolvedValue(DRAFT);
    registerPasskeyWithOptions.mockResolvedValue(undefined);
    renderPrompt();

    const button = await screen.findByTestId("member-signing-add-passkey");
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(button);
    // Safari: the passkey prompt opens in the click itself, with options fetched before.
    expect(registerPasskeyWithOptions).toHaveBeenCalledWith(OPTIONS);
    // The new passkey owns a new account: the key draft is prepared again.
    expect(await screen.findByText("Confirm my validation")).toBeTruthy();
    expect(screen.queryByTestId("member-signing-needs-passkey")).toBeNull();
    expect(draftDeviceKey).toHaveBeenCalledTimes(2);
  });

  it("says nothing when adding a passkey is cancelled, and shows other errors", async () => {
    fetchMemberSigningSummary.mockResolvedValue(summary({ pending: 1 }));
    draftDeviceKey.mockRejectedValue(new ApiRequestError(409, "needs_passkey"));
    const cancelled = Object.assign(new Error("cancelled"), { name: "NotAllowedError" });
    registerPasskeyWithOptions.mockRejectedValueOnce(cancelled).mockRejectedValueOnce(new Error("boom"));
    renderPrompt();

    const enabled = async () => {
      const button = await screen.findByTestId("member-signing-add-passkey");
      await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
      return button;
    };
    fireEvent.click(await enabled());
    expect(registerPasskeyWithOptions).toHaveBeenCalledTimes(1);
    await enabled();
    expect(screen.queryByRole("alert")).toBeNull();

    fireEvent.click(await enabled());
    expect((await screen.findByRole("alert")).textContent).toContain("Could not add a passkey");
    // A used challenge is not reused: fresh options are fetched.
    await waitFor(() => expect(fetchPasskeyRegistrationOptions.mock.calls.length).toBeGreaterThanOrEqual(3));
  });

  it("rebuilds an operation a minute before its sponsorship ends", () => {
    const now = Date.parse("2026-12-02T10:00:00.000Z");
    expect(msUntilRefresh("2026-12-02T10:10:00.000Z", now)).toBe(9 * 60_000);
    expect(msUntilRefresh("2026-12-02T10:00:30.000Z", now)).toBe(0);
  });
});
