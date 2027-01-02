import { describe, expect, it } from "vitest";
import { DEMO_URL_MAX, parseDemoUrl } from "./demo-url";

describe("parseDemoUrl", () => {
  it("keeps a public https address, as browsers read it", () => {
    for (const [value, url] of [
      ["https://bike-map.example.org", "https://bike-map.example.org/"],
      ["  HTTPS://Bike-Map.example.org/demo?lang=fr#map ", "https://bike-map.example.org/demo?lang=fr#map"],
      ["https://example.org.:8443/a b".replace(" ", "%20"), "https://example.org:8443/a%20b"],
      // Shown in punycode: a look-alike name cannot pass for another site.
      ["https://exаmple.org/", "https://xn--exmple-4nf.org/"],
    ] as const) {
      expect(parseDemoUrl(value)).toEqual({ ok: true, url });
    }
  });

  it("reads nothing as no demo", () => {
    for (const value of [undefined, null, "", "   "]) {
      expect(parseDemoUrl(value)).toEqual({ ok: true, url: null });
    }
  });

  it.each([
    "http://example.org",
    "javascript:alert(1)",
    "https:example.org",
    "example.org",
    "ftp://example.org",
    "https://user:secret@example.org",
    "https://user@example.org",
    "https://localhost",
    "https://localhost:3000/demo",
    "https://app.localhost",
    "https://printer.local",
    "https://db.internal",
    "https://intranet",
    "https://intranet.",
    "https://127.0.0.1",
    "https://2130706433",
    "https://0x7f.1/",
    "https://192.168.1.10/demo",
    "https://[::1]/",
    "https://exa mple.org",
    "https://example.org/a\nb",
    "https://",
    `https://example.org/${"a".repeat(DEMO_URL_MAX)}`,
    // Short enough as typed, too long once encoded.
    `https://example.org/${"é".repeat(100)}`,
  ])("refuses %s", (value) => {
    expect(parseDemoUrl(value)).toEqual({ ok: false });
  });
});
