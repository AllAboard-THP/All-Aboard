import { afterEach, describe, expect, it, vi } from "vitest";

const saveDeviceKey = vi.fn();
const startAuthentication = vi.fn();

vi.mock("@/lib/device-key", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/device-key")>()),
  saveDeviceKey: (...args: unknown[]) => saveDeviceKey(...args),
}));

vi.mock("@simplewebauthn/browser", () => ({
  startAuthentication: (...args: unknown[]) => startAuthentication(...args),
}));

import { approveDeviceKey, type DeviceKeyDraft } from "@/lib/member-signing-client";

const DRAFT = {
  privateKey: `0x${"11".repeat(32)}`,
  address: "0x19E7E376E7C213B7E7e7e46cc70A5dD086DAff2A",
  created: {
    sessionKey: { id: "key-1" },
    approval: {
      challenge: "q6urq6urq6urq6urq6urq6urq6urq6urq6urq6urq6s",
      webauthn: { rpId: "localhost", allowCredentials: [{ id: "cred" }], userVerification: "required" },
    },
  },
} as unknown as DeviceKeyDraft;

describe("approveDeviceKey", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    saveDeviceKey.mockReset();
    startAuthentication.mockReset();
  });

  it("keeps the approved key for this page when IndexedDB refuses it (private window)", async () => {
    startAuthentication.mockResolvedValue({ id: "cred", response: {} });
    saveDeviceKey.mockRejectedValue(new DOMException("blocked", "InvalidStateError"));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({ sessionKey: { id: "key-1", validUntil: "2027-01-06T23:05:42.000Z" } }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      ),
    );

    const key = await approveDeviceKey(DRAFT);

    expect(saveDeviceKey).toHaveBeenCalledTimes(1);
    expect(key).toEqual({
      id: "key-1",
      address: DRAFT.address,
      privateKey: DRAFT.privateKey,
      validUntil: "2027-01-06T23:05:42.000Z",
    });
  });
});
