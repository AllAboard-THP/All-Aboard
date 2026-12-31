/** Filters of the feed by state, and its search (Docs/product/help-requests.md). */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inArray } from "drizzle-orm";
import type { FeedResponse } from "@allaboard/types";
import { helpRequests, subjects } from "../db/schema";
import { openMissionWorld, type MissionWorld, type User } from "../test/missions-harness";

type Row = Partial<typeof helpRequests.$inferInsert>;

describe.skipIf(!process.env.DATABASE_URL)("feed: states and search (database)", () => {
  let world: MissionWorld;
  let author: User;
  /** In every title: other test files share the database. */
  const run = randomUUID().slice(0, 8);
  const ids: string[] = [];
  let subjectId: string;

  beforeAll(async () => {
    world = await openMissionWorld();
    author = await world.user("author");
    const [subject] = await world.db
      .insert(subjects)
      .values({ name: `Feed ${run}`, slug: `feed-${run}` })
      .returning({ id: subjects.id });
    subjectId = subject!.id;
    const add = async (name: string, values: Row = {}) => {
      const [row] = await world.db
        .insert(helpRequests)
        .values({ title: `${name} ${run}`, authorId: author.id, ...values })
        .returning({ id: helpRequests.id });
      ids.push(row!.id);
    };
    await add("quiet", { tags: ["Rust-Lang", "100%_sure"] });
    await add("urgent", { urgent: true, responsesCount: 1, subjectId });
    await add("discussed", { responsesCount: 2 });
    await add("solved", { status: "resolved", responsesCount: 1 });
    await add("solved urgent", { status: "resolved", urgent: true, subjectId });
    await add("hidden", { flaggedForModeration: true });
    await add("deleted", { deletedAt: new Date() });
  }, 60_000);
  afterAll(async () => {
    if (!world) return;
    await world.db.delete(helpRequests).where(inArray(helpRequests.id, ids));
    await world.db.delete(subjects).where(inArray(subjects.id, [subjectId]));
    await world.close();
  });

  async function feed(query: Record<string, string>) {
    const text = new URLSearchParams({ q: run, ...query }).toString();
    const result = await world.ok<FeedResponse>(world.call(null, "GET", `/feed?${text}`));
    return {
      names: result.items.map((item) => item.title.replace(` ${run}`, "")).sort(),
      total: result.pagination!.total,
      projects: result.projects,
    };
  }

  it("keeps the requests in each state, and counts them", async () => {
    const all = ["discussed", "quiet", "solved", "solved urgent", "urgent"];
    expect((await feed({})).names).toEqual(all);
    const kept: Record<string, string[]> = {
      open: ["discussed", "quiet", "urgent"],
      unanswered: ["quiet"],
      // Solved: no longer urgent.
      urgent: ["urgent"],
      resolved: ["solved", "solved urgent"],
      // Unknown: as if it was not there.
      closed: all,
    };
    for (const [state, names] of Object.entries(kept)) {
      expect(await feed({ state })).toMatchObject({ names, total: names.length });
    }
  });

  it("leaves projects out, and combines with a subject and pages", async () => {
    expect((await feed({ type: "all" })).projects).toBeDefined();
    expect((await feed({ type: "all", state: "open" })).projects).toBeUndefined();
    expect((await feed({ state: "resolved", subject: `feed-${run}` })).names).toEqual(["solved urgent"]);
    const page = await feed({ state: "open", limit: "2", page: "2" });
    expect([page.names.length, page.total]).toEqual([1, 3]);
  });

  it("finds a tag, with or without its #, and special characters as they are", async () => {
    const search = async (q: string) => {
      const result = await world.ok<FeedResponse>(
        world.call(null, "GET", `/feed?${new URLSearchParams({ q }).toString()}`),
      );
      return result.items.filter((item) => ids.includes(item.id)).map((item) => item.title);
    };
    for (const q of ["rust-lang", "#Rust", "100%_s"]) expect(await search(q)).toEqual([`quiet ${run}`]);
    // Not wildcards.
    expect(await search("%")).toEqual([`quiet ${run}`]);
    expect(await search(`qu_et ${run}`)).toEqual([]);
  });
});
