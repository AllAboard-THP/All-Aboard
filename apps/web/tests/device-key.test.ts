import { describe, expect, it } from "vitest";

import { addressOf, deviceLabel, generateDeviceKey, signDigest } from "@/lib/device-key";

// Reference values from viem (`privateKeyToAccount(...).sign({ hash })`), the
// library the API recovers session-key signatures with.
const PRIVATE_KEY = "4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318";
const ADDRESS = "0x2c7536E3605D9C16a7a3D7b1898e529396a65c23";
const DIGEST = `0x${"ab".repeat(32)}`;
const SIGNATURE =
  "0x230bbf1802ee73022fc7e33916eff735e43fece87d4a373b65475220e9ffdb6a6ae0cc3143d20c144b7d86870f63b3fcc471ca4c24ff22f36daddcdd8109f00c1b";

describe("device session key", () => {
  it("derives the checksummed address", () => {
    expect(addressOf(PRIVATE_KEY)).toBe(ADDRESS);
    expect(addressOf(`0x${PRIVATE_KEY}`)).toBe(ADDRESS);
  });

  it("signs a digest exactly as viem does (r ‖ s ‖ v)", () => {
    expect(signDigest(PRIVATE_KEY, DIGEST)).toBe(SIGNATURE);
    expect(() => signDigest(PRIVATE_KEY, "0x1234")).toThrow();
  });

  it("generates distinct keys with their address", () => {
    const a = generateDeviceKey();
    const b = generateDeviceKey();
    expect(a.privateKey).toMatch(/^[0-9a-f]{64}$/);
    expect(a.privateKey).not.toBe(b.privateKey);
    expect(addressOf(a.privateKey)).toBe(a.address);
  });

  it("names the device from its user agent", () => {
    expect(
      deviceLabel(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("Safari on iOS");
    expect(
      deviceLabel(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Edg/140.0",
      ),
    ).toBe("Edge on Windows");
    expect(
      deviceLabel("Mozilla/5.0 (Linux; Android 10; SM-G973F) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/31.0 Chrome/148.0 Mobile Safari/537.36"),
    ).toBe("Samsung Internet on Android");
    expect(deviceLabel("curl/8")).toBe("Browser");
  });
});
