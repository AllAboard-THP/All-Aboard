import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";

import type { MemberSessionKeyListResponse, RevokeMemberSessionKeyResponse } from "@allaboard/types";
import { MemberDevicesList } from "@/components/features/member-devices-list";
import { renderWithI18n } from "./i18n-test-utils";

const fetchSessionKeys = vi.fn();
const prepareDeviceRemoval = vi.fn();
const confirmDeviceRemoval = vi.fn();
const loadDeviceKey = vi.fn();
const deleteDeviceKey = vi.fn();

vi.mock("@/lib/member-signing-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/member-signing-client")>()),
  fetchSessionKeys: (...args: unknown[]) => fetchSessionKeys(...args),
  prepareDeviceRemoval: (...args: unknown[]) => prepareDeviceRemoval(...args),
  confirmDeviceRemoval: (...args: unknown[]) => confirmDeviceRemoval(...args),
}));

vi.mock("@/lib/device-key", () => ({
  loadDeviceKey: () => loadDeviceKey(),
  deleteDeviceKey: () => deleteDeviceKey(),
}));

const PHONE = "11111111-1111-4111-8111-111111111111";
const LAPTOP = "22222222-2222-4222-8222-222222222222";

const list: MemberSessionKeyListResponse = {
  items: [
    {
      id: PHONE,
      address: "0x2c7536E3605D9C16a7a3D7b1898e529396a65c23",
      label: "Samsung Internet on Android",
      status: "approved",
      validUntil: "2027-01-01T00:00:00.000Z",
      quota: 100,
      used: 0,
      usable: true,
      createdAt: "2026-12-02T08:00:00.000Z",
    },
    {
      id: LAPTOP,
      address: "0x6fF029672704cb6215e5D57a597d57bD29227044",
      label: "Firefox on Linux",
      status: "active",
      validUntil: "2027-01-01T00:00:00.000Z",
      quota: 100,
      used: 12,
      usable: true,
      createdAt: "2026-12-01T08:00:00.000Z",
    },
  ],
};

const REMOVAL: RevokeMemberSessionKeyResponse = {
  status: "ready",
  signer: "passkey",
  pending: 0,
  operation: {
    id: "8a0d2b55-6f43-4c1b-9d8e-1c2f0a3b4c5d",
    userOpHash: `0x${"cd".repeat(32)}`,
    challenge: "zc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc0",
    validUntil: "2026-12-02T08:10:00.000Z",
    count: 0,
  },
  webauthn: { rpId: "localhost", allowCredentials: [{ id: "cred" }], userVerification: "required" },
};

function renderList() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderWithI18n(
    <QueryClientProvider client={queryClient}>
      <MemberDevicesList />
    </QueryClientProvider>,
    { locale: "en" },
  );
}

describe("MemberDevicesList", () => {
  beforeEach(() => {
    for (const fn of [fetchSessionKeys, prepareDeviceRemoval, confirmDeviceRemoval, loadDeviceKey, deleteDeviceKey]) {
      fn.mockReset();
    }
    fetchSessionKeys.mockResolvedValue(list);
    loadDeviceKey.mockResolvedValue({ id: PHONE });
    deleteDeviceKey.mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
  });

  it("lists the devices, marks this one, never shows a balance", async () => {
    renderList();
    const rows = await screen.findAllByTestId("member-device");
    expect(rows).toHaveLength(2);
    await waitFor(() => expect(rows[0]!.textContent).toContain("this device"));
    expect(screen.getByTestId("member-devices").textContent).not.toMatch(/TRUST/);
  });

  it("removes a key never used at once, and forgets it on this device", async () => {
    prepareDeviceRemoval.mockResolvedValue({ status: "revoked" });
    renderList();
    await waitFor(() => expect(screen.getAllByTestId("member-device")[0]!.textContent).toContain("this device"));
    fireEvent.click(screen.getAllByTestId("member-device-remove")[0]!);
    await waitFor(() => expect(deleteDeviceKey).toHaveBeenCalledTimes(1));
    expect(prepareDeviceRemoval).toHaveBeenCalledWith(PHONE);
    expect(confirmDeviceRemoval).not.toHaveBeenCalled();
  });

  it("uninstalls an installed key after one passkey prompt, on a second click", async () => {
    prepareDeviceRemoval.mockResolvedValue(REMOVAL);
    confirmDeviceRemoval.mockResolvedValue({ status: "submitted", userOpHash: `0x${"cd".repeat(32)}`, count: 0 });
    renderList();
    fireEvent.click((await screen.findAllByTestId("member-device-remove"))[1]!);
    const confirm = await screen.findByTestId("member-device-confirm");
    expect(confirmDeviceRemoval).not.toHaveBeenCalled();
    fireEvent.click(confirm);
    // Straight from the click: the prepared operation goes to the passkey.
    expect(confirmDeviceRemoval).toHaveBeenCalledWith(REMOVAL);
    await waitFor(() => expect(fetchSessionKeys).toHaveBeenCalledTimes(2));
    expect(deleteDeviceKey).not.toHaveBeenCalled();
  });
});
