/** Missions, slice 3 (Docs/product/missions.md): the page anyone can read. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { MissionResponse, MissionsResponse, MyMissionsResponse } from "@allaboard/types";
import { missions } from "../db/schema";
import { openMissionWorld, type MissionWorld, type User } from "../test/missions-harness";

describe.skipIf(!process.env.DATABASE_URL)("missions: public page (database)", () => {
  let world: MissionWorld;
  let sofia: User;
  let alice: User;
  let bob: User;

  beforeAll(async () => {
    world = await openMissionWorld();
    [sofia, alice, bob] = await Promise.all([
      world.user("sofia", "mentor"),
      world.user("alice"),
      world.user("bob"),
    ]);
  }, 60_000);
  afterAll(() => world?.close());

  it("is readable without a session, whatever its status", async () => {
    const id = await world.mission(sofia);
    for (const status of ["open", "in_progress", "completed", "cancelled"] as const) {
      await world.db.update(missions).set({ status }).where(eq(missions.id, id));
      expect(await world.read(null, id)).toMatchObject({ id, status, author: { id: sofia.id } });
    }
    await world.refused(
      world.call(null, "GET", "/missions/not-an-id"),
      404,
      "mission_not_found",
    );
  });

  it("ignores a session that is not valid", async () => {
    const id = await world.mission(sofia);
    const res = await world.call(null, "GET", `/missions/${id}`);
    const bad = await world.callWith("Bearer not-a-token", `/missions/${id}`);
    expect([res.statusCode, bad.statusCode]).toEqual([200, 200]);
    expect(JSON.parse(bad.payload)).toEqual(JSON.parse(res.payload));
  });

  it("gives away no application, participant or message", async () => {
    const id = await world.mission(sofia);
    await world.join(sofia, alice, id);
    await world.apply(bob, id);
    const res = await world.call(null, "GET", `/missions/${id}`);
    for (const secret of [alice.id, bob.id, "I build forms.", "applicationCount", "alice"]) {
      expect(res.payload).not.toContain(secret);
    }
    expect((JSON.parse(res.payload) as MissionResponse).item).toMatchObject({ acceptedCount: 1 });
  });

  it("tells the number of applications to the author only", async () => {
    const id = await world.mission(sofia);
    await world.apply(alice, id);
    expect((await world.read(sofia, id)).applicationCount).toBe(1);
    const board = await world.ok<MyMissionsResponse>(world.call(sofia, "GET", "/me/missions"));
    expect(board.items.find((one) => one.mission.id === id)?.mission.applicationCount).toBe(1);

    expect(await world.read(alice, id)).toMatchObject({ viewerApplication: { status: "pending" } });
    expect((await world.read(alice, id)).applicationCount).toBeUndefined();
    const list = await world.ok<MissionsResponse>(world.call(bob, "GET", "/missions"));
    expect(list.items.find((one) => one.id === id)).not.toHaveProperty("applicationCount");
  });

  it("keeps the list, and hidden missions, away from visitors", async () => {
    expect((await world.call(null, "GET", "/missions")).statusCode).toBe(401);
    const id = await world.mission(sofia, { hiddenAt: new Date() });
    await world.refused(world.call(null, "GET", `/missions/${id}`), 404, "mission_not_found");
  });
});
