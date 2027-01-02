import { describe, expect, it } from "vitest";
import { closedReason, deadlineHasPassed, isLaterDay, missionHasEnded } from "./mission-state";

/** What the form stores for a day: its midnight, in UTC. */
const day = (value: string) => new Date(`${value}T00:00:00.000Z`);

describe("last day of a mission", () => {
  it("counts in full in winter (Paris is one hour ahead)", () => {
    expect(missionHasEnded(day("2027-01-10"), new Date("2027-01-10T22:59:00Z"))).toBe(false);
    expect(missionHasEnded(day("2027-01-10"), new Date("2027-01-10T23:01:00Z"))).toBe(true);
  });

  it("counts in full in summer (two hours ahead)", () => {
    expect(missionHasEnded(day("2027-07-10"), new Date("2027-07-10T21:59:00Z"))).toBe(false);
    expect(missionHasEnded(day("2027-07-10"), new Date("2027-07-10T22:01:00Z"))).toBe(true);
  });

  it("never comes without an end date", () => {
    expect(missionHasEnded(null)).toBe(false);
  });

  it("is the same for the last day to apply (slice 9)", () => {
    expect(deadlineHasPassed(day("2027-01-10"), new Date("2027-01-10T22:59:00Z"))).toBe(false);
    expect(deadlineHasPassed(day("2027-01-10"), new Date("2027-01-10T23:01:00Z"))).toBe(true);
    expect(deadlineHasPassed(day("2027-07-10"), new Date("2027-07-10T21:59:00Z"))).toBe(false);
    expect(deadlineHasPassed(day("2027-07-10"), new Date("2027-07-10T22:01:00Z"))).toBe(true);
    expect(deadlineHasPassed(null)).toBe(false);
  });

  it("compares two dates by day, whatever their hour", () => {
    expect(isLaterDay(new Date("2027-01-10T18:00:00Z"), day("2027-01-10"))).toBe(false);
    expect(isLaterDay(day("2027-01-11"), day("2027-01-10"))).toBe(true);
    expect(isLaterDay(day("2027-01-09"), day("2027-01-10"))).toBe(false);
  });
});

describe("why a mission takes no application", () => {
  const now = new Date("2027-01-10T12:00:00Z");
  const open = {
    status: "open" as const,
    endsAt: null,
    applyBy: null,
    places: 2,
    hiddenAt: null,
  };

  it("is null while there is a place", () => {
    expect(closedReason(open, 1, now)).toBeNull();
    expect(closedReason({ ...open, endsAt: day("2027-01-10") }, 0, now)).toBeNull();
  });

  it("puts the deadline after what the author did, and before the places", () => {
    const late = { ...open, applyBy: day("2027-01-09") };
    expect(closedReason({ ...open, applyBy: day("2027-01-10") }, 0, now)).toBeNull();
    expect(closedReason(late, 0, now)).toBe("deadline");
    expect(closedReason(late, 2, now)).toBe("deadline");
    expect(closedReason({ ...late, status: "in_progress" }, 0, now)).toBe("started");
    expect(closedReason({ ...late, endsAt: day("2027-01-09") }, 0, now)).toBe("ended");
    expect(closedReason({ ...late, status: "cancelled" }, 0, now)).toBe("closed");
  });

  it("says why", () => {
    expect(closedReason(open, 2, now)).toBe("full");
    expect(closedReason({ ...open, status: "in_progress" }, 0, now)).toBe("started");
    expect(closedReason({ ...open, endsAt: day("2027-01-09") }, 2, now)).toBe("ended");
    expect(
      closedReason({ ...open, status: "in_progress", endsAt: day("2027-01-09") }, 0, now),
    ).toBe("ended");
    expect(closedReason({ ...open, hiddenAt: now }, 0, now)).toBe("closed");
    for (const status of ["completed", "cancelled"] as const) {
      expect(closedReason({ ...open, status }, 0, now)).toBe("closed");
    }
  });
});
