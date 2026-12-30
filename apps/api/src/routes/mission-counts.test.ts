/** Missions, slice 5 (Docs/product/missions.md): what waits for someone. */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type {
  MeBadgesResponse,
  MyMissionApplicationsResponse,
  MyMissionsResponse,
} from "@allaboard/types";
import { missionApplications, missions } from "../db/schema";
import { openMissionWorld, type MissionWorld, type User } from "../test/missions-harness";

describe.skipIf(!process.env.DATABASE_URL)("missions: counts (database)", () => {
  let world: MissionWorld;
  let author: User;
  let alice: User;
  let bob: User;

  beforeAll(async () => {
    world = await openMissionWorld();
  }, 60_000);
  afterAll(() => world?.close());

  /** Fresh people for each test: counts add up over every mission. */
  async function people() {
    [author, alice, bob] = await Promise.all([
      world.user("author", "mentor"),
      world.user("alice"),
      world.user("bob"),
    ]);
  }
  /** Applications to answer, deliverables to validate, answers to read. */
  async function counts(viewer: User) {
    const badges = await world.ok<MeBadgesResponse>(world.call(viewer, "GET", "/me/badges"));
    return [badges.missionApplications, badges.missionDeliverables, badges.missionAnswers];
  }
  const deliver = (member: User, id: string, applicationId: string, deliverableUrl: string | null) =>
    world.ok(
      world.call(member, "PATCH", `/missions/${id}/applications/${applicationId}`, {
        deliverableUrl,
      }),
    );
  const setMission = (id: string, values: Partial<typeof missions.$inferInsert>) =>
    world.db.update(missions).set(values).where(eq(missions.id, id));

  it("counts for the author what they can still accept", async () => {
    await people();
    const id = await world.mission(author, { places: 1 });
    expect(await counts(author)).toEqual([0, 0, 0]);
    const first = await world.apply(alice, id);
    await world.apply(bob, id);
    expect(await counts(author)).toEqual([2, 0, 0]);
    expect(await counts(alice)).toEqual([0, 0, 0]);

    // Full: Bob waits, but there is nothing to do for him.
    await world.ok(world.deciding(author, id, first, "accepted"));
    expect(await counts(author)).toEqual([0, 0, 0]);
    await setMission(id, { places: 2 });
    expect(await counts(author)).toEqual([1, 0, 0]);

    for (const over of [{ status: "completed" as const }, { hiddenAt: new Date() }]) {
      await setMission(id, over);
      expect(await counts(author)).toEqual([0, 0, 0]);
      await setMission(id, { status: "in_progress", hiddenAt: null });
      expect(await counts(author)).toEqual([1, 0, 0]);
    }
  });

  it("counts a deliverable until it is validated", async () => {
    await people();
    const id = await world.mission(author);
    const application = await world.join(author, alice, id);
    await deliver(alice, id, application, "https://github.com/allaboard/web/pull/1");
    expect(await counts(author)).toEqual([0, 1, 0]);
    await deliver(alice, id, application, null);
    expect(await counts(author)).toEqual([0, 0, 0]);
    await deliver(alice, id, application, "https://github.com/allaboard/web/pull/2");
    await world.ok(world.validating(author, id, application));
    expect(await counts(author)).toEqual([0, 0, 0]);
    // Withdrawn: the work waits again.
    await world.ok(
      world.call(author, "DELETE", `/missions/${id}/applications/${application}/validation`),
    );
    expect(await counts(author)).toEqual([0, 1, 0]);
    await setMission(id, { status: "completed" });
    expect(await counts(author)).toEqual([0, 0, 0]);
  });

  it("tells the applicant each answer once", async () => {
    await people();
    const id = await world.mission(author);
    const [yes, no] = [await world.apply(alice, id), await world.apply(bob, id)];
    await world.ok(world.deciding(author, id, yes, "accepted"));
    await world.ok(world.deciding(author, id, no, "rejected"));
    const mine = async (viewer: User) =>
      (
        await world.ok<MyMissionApplicationsResponse>(
          world.call(viewer, "GET", "/me/mission-applications"),
        )
      ).items.map((one) => [one.application.status, one.application.unseen ?? false]);
    const read = (viewer: User) =>
      world.ok(world.call(viewer, "POST", "/me/mission-applications/seen"));

    expect([await counts(alice), await counts(bob)]).toEqual([
      [0, 0, 1],
      [0, 0, 1],
    ]);
    expect(await mine(bob)).toEqual([["rejected", true]]);
    await read(bob);
    expect(await counts(bob)).toEqual([0, 0, 0]);
    expect(await mine(bob)).toEqual([["rejected", false]]);
    // Alice did not read hers.
    expect(await counts(alice)).toEqual([0, 0, 1]);

    await read(alice);
    await world.ok(world.validating(author, id, yes));
    expect(await counts(alice)).toEqual([0, 0, 1]);
    await read(alice);
    expect(await counts(alice)).toEqual([0, 0, 0]);
    // The author changes their mind: that is news.
    await world.ok(world.deciding(author, id, no, "accepted"));
    expect(await counts(bob)).toEqual([0, 0, 1]);
    expect((await world.call(null, "POST", "/me/mission-applications/seen")).statusCode).toBe(401);
  });

  it("says nothing of a withdrawn application or a hidden mission", async () => {
    await people();
    const id = await world.mission(author);
    await world.join(author, alice, id);
    await world.join(author, bob, id);
    await world.ok(world.call(alice, "DELETE", `/missions/${id}/applications/mine`));
    expect(await counts(alice)).toEqual([0, 0, 0]);
    await setMission(id, { hiddenAt: new Date() });
    expect(await counts(bob)).toEqual([0, 0, 0]);
  });

  it("puts what waits for the author first on the board", async () => {
    await people();
    const at = (day: number) => new Date(Date.UTC(2026, 10, day));
    const oldWaiting = await world.mission(author, { createdAt: at(1) });
    const delivered = await world.mission(author, { createdAt: at(2) });
    const quiet = await world.mission(author, { createdAt: at(3) });
    const full = await world.mission(author, { createdAt: at(4), places: 1 });
    await world.apply(alice, oldWaiting);
    const work = await world.join(author, alice, delivered);
    await deliver(alice, delivered, work, "https://allaboard.fr/demo");
    const waitsForNothing = await world.apply(bob, full);
    await world.join(author, alice, full);
    const board = await world.ok<MyMissionsResponse>(world.call(author, "GET", "/me/missions"));
    expect(board.items.map((one) => one.mission.id)).toEqual([delivered, oldWaiting, full, quiet]);
    // Same rule as the count.
    expect(await counts(author)).toEqual([1, 1, 0]);
    expect(waitsForNothing).toBeTruthy();
  });

  it("keeps old answers quiet after the migration, and can run again", async () => {
    await people();
    const id = await world.mission(author);
    await world.join(author, alice, id);
    const sqlFile = path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../drizzle/0046_mission_answers_seen.sql",
    );
    const migration = readFileSync(sqlFile, "utf8");
    const client = await world.pool.connect();
    try {
      // On a copy of the table, as it was before: the real one serves other tests.
      await client.query("BEGIN");
      await client.query("CREATE SCHEMA before_slice_5");
      await client.query(
        "CREATE TABLE before_slice_5.mission_applications AS SELECT id FROM public.mission_applications WHERE applicant_id = $1",
        [alice.id],
      );
      await client.query("SET LOCAL search_path TO before_slice_5");
      await client.query(migration);
      const once = await client.query("SELECT seen_at FROM mission_applications");
      expect(once.rows).toHaveLength(1);
      expect(once.rows[0].seen_at).not.toBeNull();
      await client.query("UPDATE mission_applications SET seen_at = NULL");
      await client.query(migration);
      const twice = await client.query("SELECT seen_at FROM mission_applications");
      expect(twice.rows[0].seen_at).toBeNull();
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
    const [row] = await world.db
      .select({ seenAt: missionApplications.seenAt })
      .from(missionApplications)
      .where(eq(missionApplications.applicantId, alice.id));
    expect(row!.seenAt).toBeNull();
  });
});
