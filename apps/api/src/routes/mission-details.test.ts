/** Missions, slice 9 (Docs/product/missions.md): where, how much time, until when. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import type {
  MeBadgesResponse,
  Mission,
  MissionResponse,
  MissionsResponse,
  MyMissionsResponse,
} from "@allaboard/types";
import { denylistPatterns, missions } from "../db/schema";
import { deadlineHasPassed, deadlinePassed } from "../lib/mission-state";
import { openMissionWorld, type MissionWorld, type User } from "../test/missions-harness";

const DAY_MS = 24 * 60 * 60 * 1000;
/**
 * What the form stores for a day: its midnight, in UTC. Counted from today in
 * Paris, which is already tomorrow in UTC terms late in the evening.
 */
function inDays(days: number): string {
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
  return new Date(Date.parse(`${today}T00:00:00.000Z`) + days * DAY_MS).toISOString();
}

describe.skipIf(!process.env.DATABASE_URL)("missions: practical details (database)", () => {
  let world: MissionWorld;
  let author: User;
  let alice: User;

  beforeAll(async () => {
    world = await openMissionWorld();
  }, 60_000);
  beforeEach(async () => {
    [author, alice] = await Promise.all([world.user("author", "mentor"), world.user("alice")]);
  });
  afterAll(() => world?.close());

  type Body = Record<string, unknown>;
  const posting = (body: Body) =>
    world.call(author, "POST", "/missions", {
      kind: "freelance",
      title: "Booking form",
      description: "An accessible booking form, with tests.",
      ...body,
    });
  const post = async (body: Body) => (await world.ok<MissionResponse>(posting(body))).item;
  const editing = (id: string, body: Body) => world.call(author, "PATCH", `/missions/${id}`, body);
  const edit = async (id: string, body: Body) =>
    (await world.ok<MissionResponse>(editing(id, body))).item;
  const details = ({ workMode, city, workload, applyBy }: Mission) => ({
    workMode,
    city,
    workload,
    applyBy,
  });

  it("keeps the four details, for a visitor too", async () => {
    const applyBy = inDays(10);
    const said = { workMode: "hybrid", city: "Lyon", workload: "About 2 days a week", applyBy };
    const { id } = await post({ ...said, city: "  Lyon " });
    expect(details(await world.read(null, id))).toEqual(said);
    expect(await edit(id, { title: "Another title" })).toMatchObject(said);
    expect(details(await edit(id, { workload: "", applyBy: null }))).toEqual({
      workMode: "hybrid",
      city: "Lyon",
    });
  });

  it("asks for a city where there is a place to go to, and erases it otherwise", async () => {
    for (const workMode of ["on_site", "hybrid"]) {
      await world.refused(posting({ workMode }), 400, "city_required");
      await world.refused(posting({ workMode, city: "  " }), 400, "city_required");
    }
    expect(details(await post({ workMode: "remote", city: "Lyon" }))).toEqual({
      workMode: "remote",
    });
    const { id } = await post({ workMode: "on_site", city: "Lyon" });
    await world.refused(editing(id, { city: null }), 400, "city_required");
    expect(details(await edit(id, { workMode: "hybrid" }))).toMatchObject({ city: "Lyon" });
    expect((await edit(id, { workMode: "remote" })).city).toBeUndefined();
    // The city left with the change: it has to be said again.
    await world.refused(editing(id, { workMode: "on_site" }), 400, "city_required");
  });

  it("still takes a mission from a client that knows none of this", async () => {
    const { id } = await post({});
    expect(details(await world.read(author, id))).toEqual({});
    expect(details(await edit(id, { places: 3, city: "Lyon" }))).toEqual({});
    for (const body of [{ workMode: "moon" }, { workload: "x".repeat(101) }, { applyBy: "soon" }]) {
      await world.refused(posting(body), 400, "invalid_body");
    }
  });

  it("moderates the city and the time needed", async () => {
    const pattern = `grosmot${world.run}`;
    await world.db.insert(denylistPatterns).values({ label: "test", pattern });
    try {
      for (const body of [{ workMode: "on_site", city: pattern }, { workload: pattern }]) {
        await world.refused(posting(body), 422, "content_rejected");
        const { id } = await post({});
        await world.refused(editing(id, body), 422, "content_rejected");
      }
    } finally {
      await world.db.delete(denylistPatterns).where(eq(denylistPatterns.pattern, pattern));
    }
  });

  describe("the deadline", () => {
    it("is not later than the end, whichever one moves", async () => {
      await world.refused(
        posting({ applyBy: inDays(11), endsAt: inDays(10) }),
        400,
        "deadline_after_end",
      );
      const { id } = await post({ applyBy: inDays(10), endsAt: inDays(10) });
      await world.refused(editing(id, { applyBy: inDays(11) }), 400, "deadline_after_end");
      await world.refused(editing(id, { endsAt: inDays(9) }), 400, "deadline_after_end");
      await world.ok(editing(id, { applyBy: inDays(11), endsAt: inDays(12) }));
      // Later than the start: people join along the way.
      await world.ok(editing(id, { startsAt: inDays(2) }));
    });

    it("closes the applications, and opens them again when it moves", async () => {
      const { id } = await post({ applyBy: inDays(0), places: 2 });
      expect((await world.read(alice, id)).applicationsOpen).toBe(true);
      await world.db
        .update(missions)
        .set({ applyBy: new Date(inDays(-2)) })
        .where(eq(missions.id, id));
      expect(await world.read(alice, id)).toMatchObject({
        applicationsOpen: false,
        applicationsClosedReason: "deadline",
      });
      await world.refused(world.applying(alice, id), 409, "mission_deadline_passed");
      await edit(id, { applyBy: inDays(3) });
      await world.apply(alice, id);
    });

    it("leaves the author free to choose, and the mission on the list", async () => {
      const { id } = await post({ places: 1 });
      const application = await world.apply(alice, id);
      await world.db
        .update(missions)
        .set({ applyBy: new Date(inDays(-2)) })
        .where(eq(missions.id, id));
      const waiting = async () =>
        (await world.ok<MeBadgesResponse>(world.call(author, "GET", "/me/badges")))
          .missionApplications;
      expect(await waiting()).toBe(1);
      const list = await world.ok<MissionsResponse>(world.call(alice, "GET", "/missions"));
      expect(list.items.some((one) => one.id === id)).toBe(true);
      await world.ok(world.deciding(author, id, application, "accepted"));
      expect(await waiting()).toBe(0);
      const board = await world.ok<MyMissionsResponse>(world.call(author, "GET", "/me/missions"));
      expect(board.items[0]!.mission).toMatchObject({
        acceptedCount: 1,
        applicationsClosedReason: "deadline",
      });
    });

    it("says the same in SQL as in code, and stops the alerts", async () => {
      const skill = await world.skill("react");
      await world.ok(world.call(alice, "PUT", `/me/mission-alerts/${skill.id}`));
      const dates = [null, -3, -2, 0, 1].map((days) =>
        days === null ? null : new Date(inDays(days)),
      );
      const ids = await Promise.all(
        dates.map((applyBy) => world.mission(author, { applyBy, skillIds: [skill.id] })),
      );
      const over = await world.db
        .select({ id: missions.id })
        .from(missions)
        .where(and(inArray(missions.id, ids), deadlinePassed()));
      const expected = ids.filter((_id, index) => deadlineHasPassed(dates[index]!));
      expect(over.map((row) => row.id).sort()).toEqual([...expected].sort());
      expect(expected).toHaveLength(2);
      const badges = await world.ok<MeBadgesResponse>(world.call(alice, "GET", "/me/badges"));
      expect(badges.missionAlerts).toBe(3);
    });
  });

  it("filters what is remote, with the other filters", async () => {
    const skill = await world.skill("ruby");
    const add = (values: Partial<typeof missions.$inferInsert>) =>
      world.mission(author, { skillIds: [skill.id], ...values });
    const remote = await add({ workMode: "remote" });
    const jam = await add({ workMode: "remote", kind: "hackathon" });
    const done = await add({ workMode: "remote", status: "completed" });
    await add({ workMode: "hybrid", city: "Lyon" });
    await add({ workMode: "on_site", city: "Lyon" });
    await add({});
    const listed = async (query: string) =>
      (
        await world.ok<MissionsResponse>(
          world.call(alice, "GET", `/missions?skill=${skill.slug}${query}`),
        )
      ).items
        .map((one) => one.id)
        .sort();
    expect(await listed("&where=remote")).toEqual([remote, jam].sort());
    expect(await listed("&where=remote&kind=hackathon")).toEqual([jam]);
    expect(await listed("&where=remote&status=completed")).toEqual([done]);
    // Not a filter we know: everything that is current.
    expect(await listed("&where=lyon")).toHaveLength(5);
  });
});
