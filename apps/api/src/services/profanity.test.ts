import { describe, it, expect, vi } from "vitest";
import type { AppDatabase } from "../db/client.js";
import {
  contentShouldBeFlagged,
  isValidRegexPattern,
  matchesBannedRegex,
  matchesLocalModerationRules,
} from "./profanity.js";

function mockDbWithDenylist(rows: Array<{ pattern: string }>): AppDatabase {
  return {
    select: () => ({
      from: () => ({
        where: () => Promise.resolve(rows),
      }),
    }),
  } as unknown as AppDatabase;
}

describe("profanity", () => {
  it("matchesBannedRegex detects hardcoded terms", () => {
    expect(matchesBannedRegex("what the fuck")).toBe(true);
    expect(matchesBannedRegex("bonjour le monde")).toBe(false);
  });

  it("isValidRegexPattern rejects invalid regex", () => {
    expect(isValidRegexPattern("[invalid")).toBe(false);
    expect(isValidRegexPattern("spam+")).toBe(true);
  });

  it("matchesLocalModerationRules checks regex before denylist", async () => {
    const db = mockDbWithDenylist([{ pattern: "unique-denylist-token" }]);
    await expect(
      matchesLocalModerationRules(db, "what the fuck"),
    ).resolves.toBe(true);
    await expect(
      matchesLocalModerationRules(db, "contains unique-denylist-token"),
    ).resolves.toBe(true);
    await expect(
      matchesLocalModerationRules(db, "clean content"),
    ).resolves.toBe(false);
  });

  it("contentShouldBeFlagged skips agent when local rules do not match", async () => {
    const db = mockDbWithDenylist([]);
    const evaluateModeration = vi.fn().mockResolvedValue(true);
    await expect(
      contentShouldBeFlagged(db, "bonjour", evaluateModeration),
    ).resolves.toBe(false);
    expect(evaluateModeration).not.toHaveBeenCalled();
  });

  it("contentShouldBeFlagged asks for a second opinion after a local hit", async () => {
    const db = mockDbWithDenylist([]);
    const evaluateModeration = vi.fn().mockResolvedValue(false);
    await expect(
      contentShouldBeFlagged(db, "what the fuck", evaluateModeration),
    ).resolves.toBe(false);
    expect(evaluateModeration).toHaveBeenCalledWith("what the fuck");
  });
});
