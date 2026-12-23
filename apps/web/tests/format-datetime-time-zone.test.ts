import { describe, expect, it } from "vitest";

import {
  formatDate,
  formatDateTime,
  formatDay,
  formatShortDateTime,
} from "@/lib/format-datetime";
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

  it("names the day of a message in Paris", () => {
    expect(formatDay("2026-12-19T23:30:00.000Z", "fr")).toBe("20 décembre 2026");
  });

  it("shortens a date in a list, and keeps the year of an older one", () => {
    const now = new Date("2026-12-23T12:00:00.000Z");
    expect(formatShortDateTime("2026-12-19T12:30:00.000Z", "fr", now)).toMatch(/^19 déc\.?,? .*13:30$/);
    expect(formatShortDateTime("2025-12-19T12:30:00.000Z", "fr", now)).toContain("2025");
    // New Year's Eve in UTC is already the next year in Paris.
    expect(formatShortDateTime("2025-12-31T23:30:00.000Z", "fr", now)).toContain("00:30");
  });
});
