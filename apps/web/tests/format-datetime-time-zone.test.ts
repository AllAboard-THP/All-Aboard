import { describe, expect, it } from "vitest";

import { formatDate, formatDateTime } from "@/lib/format-datetime";
import { formatRelativeTime } from "@/lib/format-relative-time";

// Server (UTC) and browser (Paris) must print the same text, or React
// reports a hydration error (#418). 12:30 UTC is 13:30 in Paris in winter.
describe("dates use the app time zone", () => {
  it("prints the Paris hour whatever the process time zone", () => {
    expect(formatDateTime("2026-12-19T12:30:00.000Z", "fr")).toContain("13:30");
    expect(formatDateTime("2026-07-01T12:30:00.000Z", "fr")).toContain("14:30");
  });

  it("prints the Paris day near midnight UTC", () => {
    expect(formatDate("2026-12-19T23:30:00.000Z", "fr")).toContain("20");
    expect(formatRelativeTime("2026-01-19T23:30:00.000Z", "fr")).toContain("20");
  });
});
