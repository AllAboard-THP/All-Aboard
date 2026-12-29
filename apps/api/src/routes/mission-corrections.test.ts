/** Missions, slice 2 (Docs/product/missions.md). */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import type {
  MissionsResponse,
  MyMissionApplicationsResponse,
  MyMissionsResponse,
  UserExperiencesResponse,
} from "@allaboard/types";
import { missionApplications, missions } from "../db/schema";
import { endedMission, missionHasEnded } from "../lib/mission-state";
import { openMissionWorld, type MissionWorld, type User } from "../test/missions-harness";

describe.skipIf(!process.env.DATABASE_URL)("missions: corrections (database)", () => {
  let world: MissionWorld;
  let sofia: User;
  let alice: User;
  let bob: User;
  let carol: User;
  let admin: User;

  beforeAll(async () => {
    world = await openMissionWorld();
    [sofia, alice, bob, carol, admin] = await Promise.all([
      world.user("sofia", "mentor"),
      world.user("alice"),
      world.user("bob"),
      world.user("carol"),
      world.user("admin", "admin"),
    ]);
  }, 60_000);
  afterAll(() => world?.close());

  const listed = async (viewer: User, query = "") =>
    (await world.ok<MissionsResponse>(world.call(viewer, "GET", `/missions${query}`))).items.map(
      (item) => item.id,
    );

  it("closes when full, and opens again when a place is free", async () => {
    const id = await world.mission(sofia, { places: 1 });
    expect(await world.read(bob, id)).toMatchObject({ applicationsOpen: true });

    await world.join(sofia, alice, id);
    expect(await world.read(bob, id)).toMatchObject({
      status: "open",
      applicationsOpen: false,
      applicationsClosedReason: "full",
    });
    await world.refused(world.applying(bob, id), 409, "mission_full");

    await world.ok(world.call(alice, "DELETE", `/missions/${id}/applications/mine`));
    expect((await world.read(bob, id)).applicationsClosedReason).toBeUndefined();
    await world.apply(bob, id);
  });

  it("gives the last place to one of two members accepted at once", async () => {
    const id = await world.mission(sofia, { places: 1 });
    const applications = [await world.apply(alice, id), await world.apply(bob, id)];
    const codes = (
      await Promise.all(applications.map((one) => world.deciding(sofia, id, one, "accepted")))
    ).map((res) => res.statusCode);
    expect(codes.sort()).toEqual([200, 409]);
    expect((await world.read(sofia, id)).acceptedCount).toBe(1);
  });

  it("closes after its last day, but lets the author accept who applied before", async () => {
    const id = await world.mission(sofia);
    const waiting = await world.apply(alice, id);
    await world.db
      .update(missions)
      .set({ endsAt: world.daysFromNow(-2) })
      .where(eq(missions.id, id));
    expect((await world.read(bob, id)).applicationsClosedReason).toBe("ended");
    await world.refused(world.applying(bob, id), 409, "mission_ended");
    await world.ok(world.deciding(sofia, id, waiting, "accepted"));

    expect(await listed(bob)).not.toContain(id);
    expect(await listed(bob, "?status=completed")).toContain(id);
  });

  it("counts days the same way in SQL and in the code", async () => {
    const now = new Date();
    const ids: string[] = [];
    const expected: string[] = [];
    for (let hours = -52; hours <= 52; hours += 4) {
      const endsAt = new Date(now.getTime() + hours * 60 * 60 * 1000);
      const id = await world.mission(sofia, { endsAt });
      ids.push(id);
      if (missionHasEnded(endsAt, now)) expected.push(id);
    }
    const rows = await world.db
      .select({ id: missions.id })
      .from(missions)
      .where(and(inArray(missions.id, ids), endedMission()));
    expect(rows.map((row) => row.id).sort()).toEqual(expected.sort());
    expect(expected.length).toBeGreaterThan(5);
    expect(expected.length).toBeLessThan(ids.length - 5);
  });

  it("starts, and opens its applications again", async () => {
    const id = await world.mission(sofia);
    const move = (status: string) => world.call(sofia, "PATCH", `/missions/${id}`, { status });
    await world.ok(move("in_progress"));
    expect((await world.read(bob, id)).applicationsClosedReason).toBe("started");
    await world.refused(world.applying(bob, id), 409, "mission_not_open");
    expect(await listed(bob)).toContain(id);
    await world.ok(move("open"));
    await world.apply(bob, id);
  });

  it("hides a mission from everyone but its author and admins", async () => {
    const id = await world.mission(sofia);
    const waiting = await world.apply(bob, id);
    const accepted = await world.join(sofia, alice, id);
    const hide = (viewer: User, method: "PUT" | "DELETE" = "PUT", mission = id) =>
      world.call(viewer, method, `/admin/missions/${mission}/hidden`);

    await world.refused(hide(sofia), 403, "forbidden");
    await world.refused(hide(admin, "PUT", crypto.randomUUID()), 404, "mission_not_found");
    await world.refused(hide(admin, "PUT", "not-an-id"), 404, "mission_not_found");
    await world.ok(hide(admin));
    await world.ok(hide(admin));

    for (const viewer of [alice, carol]) {
      await world.refused(world.call(viewer, "GET", `/missions/${id}`), 404, "mission_not_found");
    }
    await world.refused(world.applying(carol, id), 404, "mission_not_found");
    expect(await listed(admin)).not.toContain(id);
    const mine = await world.ok<MyMissionApplicationsResponse>(
      world.call(alice, "GET", "/me/mission-applications"),
    );
    expect(mine.items.map((item) => item.mission.id)).not.toContain(id);

    for (const viewer of [sofia, admin]) {
      expect(await world.read(viewer, id)).toMatchObject({ hidden: true, applicationsOpen: false });
    }
    const board = await world.ok<MyMissionsResponse>(world.call(sofia, "GET", "/me/missions"));
    expect(board.items.find((item) => item.mission.id === id)?.mission.hidden).toBe(true);
    await world.ok(world.call(sofia, "PATCH", `/missions/${id}`, { title: "Another title" }));
    await world.refused(world.deciding(sofia, id, waiting, "accepted"), 409, "mission_hidden");
    await world.refused(world.validating(sofia, id, accepted), 409, "mission_hidden");

    await world.ok(hide(admin, "DELETE"));
    expect((await world.read(carol, id)).hidden).toBeUndefined();
    expect(await listed(carol)).toContain(id);
    await world.ok(world.validating(sofia, id, accepted));
  });

  it("keeps the experience of a hidden mission, without its title or address", async () => {
    const id = await world.mission(sofia, { title: `Secret client ${world.run}` });
    const accepted = await world.join(sofia, carol, id);
    await world.ok(world.validating(sofia, id, accepted, { comment: "Careful work." }));
    await world.ok(world.call(admin, "PUT", `/admin/missions/${id}/hidden`));

    const res = await world.call(null, "GET", `/users/${carol.id}/experiences`);
    expect(res.payload).not.toContain("Secret client");
    expect(res.payload).not.toContain(id);
    const [item] = (JSON.parse(res.payload) as UserExperiencesResponse).items;
    expect(item).toMatchObject({
      mission: { kind: "freelance", hidden: true },
      attester: { id: sofia.id },
      comment: "Careful work.",
    });
  });

  it("respects blocks, whoever blocked", async () => {
    const [mentor, first, second] = await Promise.all([
      world.user("mentor", "mentor"),
      world.user("first"),
      world.user("second"),
    ]);
    const id = await world.mission(mentor);
    const other = await world.mission(mentor);
    const pending = await world.apply(first, id);
    const accepted = await world.join(mentor, first, other);
    const waiting = await world.apply(second, id);

    await world.ok(world.call(mentor, "POST", `/users/${first.id}/block`));
    await world.ok(world.call(second, "POST", `/users/${mentor.id}/block`));
    const states = await world.db
      .select({ id: missionApplications.id, status: missionApplications.status })
      .from(missionApplications)
      .where(inArray(missionApplications.id, [pending, accepted, waiting]));
    expect(Object.fromEntries(states.map((row) => [row.id, row.status]))).toEqual({
      [pending]: "withdrawn",
      [accepted]: "accepted",
      [waiting]: "withdrawn",
    });
    for (const member of [first, second]) {
      await world.refused(world.applying(member, id), 403, "blocked");
    }
  });
});
