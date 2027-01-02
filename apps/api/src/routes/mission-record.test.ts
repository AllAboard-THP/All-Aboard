/** Missions, slice 10 (Docs/product/missions.md): what an author has done. */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq } from "drizzle-orm";
import type {
  DeclinePendingResponse,
  MeBadgesResponse,
  MissionPushPayload,
  MyMissionsResponse,
  UserMissionsResponse,
} from "@allaboard/types";
import type { AppDatabase } from "../db/client";
import {
  experienceCertifications,
  missionApplications,
  missions,
  pushSubscriptions,
  users,
} from "../db/schema";
import { loadAuthorRecord } from "../lib/mission-record";
import { resetMissionPushForTests } from "../services/mission-push";
import { setPushSenderForTests } from "../services/push";
import { openMissionWorld, type MissionWorld, type User } from "../test/missions-harness";

const DAY_MS = 24 * 60 * 60 * 1000;
/** One instant for all: two dates read a millisecond apart would round up to one more day. */
const NOW = Date.now();
const daysAgo = (days: number) => new Date(NOW - days * DAY_MS);

describe.skipIf(!process.env.DATABASE_URL)("missions: the author's record (database)", () => {
  let world: MissionWorld;
  let author: User;
  let alice: User;
  let bob: User;

  beforeAll(async () => {
    world = await openMissionWorld();
  }, 60_000);
  beforeEach(async () => {
    [author, alice, bob] = await Promise.all([
      world.user("author", "mentor"),
      world.user("alice"),
      world.user("bob"),
    ]);
  });
  afterAll(() => world?.close());

  type MissionValues = Partial<typeof missions.$inferInsert>;
  type ApplicationValues = Partial<typeof missionApplications.$inferInsert>;

  /** One application, on a mission of its own. */
  async function applied(
    applicant: User,
    application: ApplicationValues,
    mission: MissionValues = {},
  ) {
    const missionId = await world.mission(author, mission);
    const [row] = await world.db
      .insert(missionApplications)
      .values({ missionId, applicantId: applicant.id, message: "Hello.", ...application })
      .returning({ id: missionApplications.id });
    return { missionId, applicationId: row!.id };
  }
  /** Answered after each of these numbers of days. `null`: still waiting, for 20 days. */
  async function answers(waits: (number | null)[], mission: MissionValues = {}) {
    for (const wait of waits) {
      await applied(
        alice,
        wait === null ?
          { appliedAt: daysAgo(20) }
        : { appliedAt: daysAgo(60), firstAnsweredAt: daysAgo(60 - wait), status: "rejected" },
        mission,
      );
    }
  }
  async function validated(member: User, mission: MissionValues, revokedAt: Date | null = null) {
    const { missionId, applicationId } = await applied(member, { status: "accepted" }, mission);
    await world.db.insert(experienceCertifications).values({
      missionId,
      applicationId,
      recipientId: member.id,
      attesterId: author.id,
      revokedAt,
    });
    return missionId;
  }
  /** What a visitor reads. */
  const profile = (who: User = author) =>
    world.ok<UserMissionsResponse>(world.call(null, "GET", `/users/${who.id}/missions`));
  const record = async () => (await profile()).record;
  /** What the author alone reads. */
  const mine = async () =>
    (await world.ok<MyMissionsResponse>(world.call(author, "GET", "/me/missions"))).answers;

  describe("missions and people", () => {
    it("counts what was finished with someone, and people once", async () => {
      expect(await record()).toEqual({ completedMissions: 0, validatedPeople: 0 });
      await validated(alice, { status: "completed" });
      await validated(alice, { status: "completed" });
      await validated(bob, { status: "in_progress" });
      // Nobody validated, a validation withdrawn, a mission hidden: nothing to say.
      await world.mission(author, { status: "completed" });
      await validated(bob, { status: "completed" }, new Date());
      await validated(await world.user("carol"), { status: "completed", hiddenAt: new Date() });
      expect(await record()).toEqual({ completedMissions: 2, validatedPeople: 2 });
    });

    it("is on the mission page for a visitor, with the headline and no name", async () => {
      await world.db
        .update(users)
        .set({ headline: "  Lead developer " })
        .where(eq(users.id, author.id));
      const id = await validated(alice, { status: "completed" });
      const page = await world.read(null, id);
      expect(page.authorRecord).toEqual({ completedMissions: 1, validatedPeople: 1 });
      expect(page.author.headline).toBe("Lead developer");
      const said = JSON.stringify([page, await profile()]);
      for (const secret of [alice.id, `alice ${world.run}`, "received", "applicationCount"]) {
        expect(said).not.toContain(secret);
      }
    });
  });

  describe("the answer time", () => {
    it("needs five applications", async () => {
      await answers([1, 1, 1, 1]);
      expect((await record()).answerDays).toBeUndefined();
      expect(await mine()).toEqual({ received: 4, answered: 4, days: 1, shown: false });
      await answers([1]);
      expect((await record()).answerDays).toBe(1);
      expect((await mine()).shown).toBe(true);
    });

    it("needs an answer for four out of five", async () => {
      await answers([2, 2, 2, 2, null]);
      expect((await record()).answerDays).toBe(2);
      expect(await mine()).toEqual({ received: 5, answered: 4, days: 2, shown: true });
      await answers([null, null]);
      expect((await record()).answerDays).toBeUndefined();
      // 6 out of 7 are needed.
      expect(await mine()).toEqual({
        received: 7,
        answered: 4,
        days: 2,
        shown: false,
        toAnswer: 2,
      });
    });

    it("is the median, in days rounded up, up to 14", async () => {
      await answers([0.05, 0.1, 1.2, 9, 13]);
      expect((await record()).answerDays).toBe(2);
      await answers([13.5, 13.5, 13.5, 13.5, 13.5, 13.5]);
      expect((await record()).answerDays).toBe(14);
      await answers(Array.from({ length: 14 }, () => 14.5));
      expect((await record()).answerDays).toBeUndefined();
      expect(await mine()).toEqual({ received: 25, answered: 25, days: 15, shown: false });
    });

    it("leaves two weeks to answer", async () => {
      await answers([1, 1, 1, 1]);
      await applied(alice, { appliedAt: daysAgo(13.9) });
      expect((await mine()).received).toBe(4);
      await applied(alice, { appliedAt: daysAgo(14.1) });
      expect(await mine()).toMatchObject({ received: 5, answered: 4, shown: true });
      // Completing the mission is not an answer.
      await answers([null], { status: "completed" });
      expect(await mine()).toMatchObject({ received: 6, answered: 4, shown: false, toAnswer: 1 });
    });

    it("leaves out what the author could not, or did not have to, answer", async () => {
      await answers([1, null], { status: "cancelled" });
      await answers([1, null], { hiddenAt: new Date() });
      await applied(alice, { appliedAt: daysAgo(400), firstAnsweredAt: daysAgo(399) });
      await applied(alice, { appliedAt: daysAgo(20), status: "withdrawn" });
      expect(await mine()).toEqual({ received: 0, answered: 0, shown: false });
      // Answered, then withdrawn: they did get an answer.
      await applied(alice, {
        appliedAt: daysAgo(20),
        firstAnsweredAt: daysAgo(18),
        status: "withdrawn",
      });
      expect(await mine()).toMatchObject({ received: 1, answered: 1, days: 2 });
    });

    it("keeps the first answer when the author changes their mind, and starts again", async () => {
      const id = await world.mission(author);
      const application = await world.apply(alice, id);
      const dates = async () => {
        const [row] = await world.db
          .select()
          .from(missionApplications)
          .where(eq(missionApplications.id, application));
        return row!;
      };
      expect((await dates()).firstAnsweredAt).toBeNull();
      await world.ok(world.deciding(author, id, application, "rejected"));
      const first = await dates();
      expect(first.firstAnsweredAt!.getTime()).toBeGreaterThanOrEqual(first.appliedAt.getTime());
      await world.ok(world.deciding(author, id, application, "accepted"));
      expect((await dates()).firstAnsweredAt).toEqual(first.firstAnsweredAt);
      expect((await dates()).decidedAt!.getTime()).toBeGreaterThan(first.decidedAt!.getTime());

      await world.ok(world.call(alice, "DELETE", `/missions/${id}/applications/mine`));
      await world.apply(alice, id);
      const again = await dates();
      expect(again.firstAnsweredAt).toBeNull();
      expect(again.appliedAt.getTime()).toBeGreaterThan(first.appliedAt.getTime());
      expect(again.createdAt).toEqual(first.createdAt);
    });
  });

  it("asks the database the same number of questions for 1 and for 50 missions", async () => {
    let queries = 0;
    const counted = drizzle(world.pool, {
      logger: { logQuery: () => void (queries += 1) },
    }) as unknown as AppDatabase;
    const ask = async () => {
      queries = 0;
      await loadAuthorRecord(counted, author.id);
      return queries;
    };
    await answers([1]);
    const one = await ask();
    await answers(Array.from({ length: 49 }, () => 1));
    expect(await ask()).toBe(one);
    expect(one).toBe(2);
  });

  describe("answering everyone left", () => {
    let sent: { to: string; payload: MissionPushPayload }[];
    beforeEach(() => {
      sent = [];
      resetMissionPushForTests();
      setPushSenderForTests({
        async send(target, body) {
          const payload = JSON.parse(body) as MissionPushPayload;
          sent.push({ to: target.endpoint.split("/").at(-1)!, payload });
          return "sent";
        },
      });
    });
    afterEach(() => setPushSenderForTests(undefined));
    const subscribe = (who: User) =>
      world.db.insert(pushSubscriptions).values({
        userId: who.id,
        endpoint: `https://fcm.googleapis.com/fcm/send/${who.id}`,
        p256dh: "BPub",
        auth: "secret",
      });
    const decline = (who: User | null, id: string) =>
      world.call(who, "POST", `/missions/${id}/applications/decline-pending`);

    it("answers those who wait, and nobody else, like one answer at a time", async () => {
      const id = await world.mission(author, { places: 1, title: "Booking form" });
      const [chosen, gone] = await Promise.all([world.user("chosen"), world.user("gone")]);
      await world.join(author, chosen, id);
      // Applied before the only place was taken.
      await world.db.update(missions).set({ places: 5 }).where(eq(missions.id, id));
      const waiting = await world.apply(alice, id);
      await world.apply(bob, id);
      await world.apply(gone, id);
      await world.ok(world.call(gone, "DELETE", `/missions/${id}/applications/mine`));
      await Promise.all([alice, bob, chosen, gone].map(subscribe));
      sent = [];

      expect(await world.ok<DeclinePendingResponse>(decline(author, id))).toEqual({ declined: 2 });
      await vi.waitFor(() => expect(sent).toHaveLength(2), { timeout: 3000 });
      expect(sent.map((one) => one.to).sort()).toEqual([alice.id, bob.id].sort());
      expect(sent[0]!.payload).toEqual({
        type: "mission",
        missionId: id,
        missionTitle: "Booking form",
        event: "answer",
        url: "/dashboard/missions",
      });
      const rows = await world.db
        .select()
        .from(missionApplications)
        .where(eq(missionApplications.missionId, id));
      const of = (who: User) => rows.find((row) => row.applicantId === who.id)!;
      expect([of(alice), of(bob), of(chosen), of(gone)].map((row) => row.status)).toEqual([
        "rejected",
        "rejected",
        "accepted",
        "withdrawn",
      ]);
      expect(of(alice).firstAnsweredAt).not.toBeNull();
      const news = await world.ok<MeBadgesResponse>(world.call(alice, "GET", "/me/badges"));
      expect(news.missionAnswers).toBe(1);

      expect(await world.ok(decline(author, id))).toEqual({ declined: 0 });
      // The author can still change their mind.
      await world.ok(world.deciding(author, id, waiting, "accepted"));
    });

    it("works once the mission is completed, for its author only", async () => {
      const id = await world.mission(author);
      await world.apply(alice, id);
      await world.db.update(missions).set({ status: "completed" }).where(eq(missions.id, id));
      await world.refused(decline(bob, id), 403, "forbidden");
      await world.refused(decline(author, randomUUID()), 404, "mission_not_found");
      expect((await decline(null, id)).statusCode).toBe(401);
      expect(await world.ok(decline(author, id))).toEqual({ declined: 1 });
    });
  });

  it("lists the five latest missions on the profile, without the cancelled and hidden ones", async () => {
    expect(await profile(alice)).toEqual({
      record: { completedMissions: 0, validatedPeople: 0 },
      items: [],
    });
    const at = (day: number) => ({ createdAt: new Date(Date.UTC(2026, 0, day)) });
    const ids: string[] = [];
    for (let day = 1; day <= 6; day += 1) ids.push(await world.mission(author, at(day)));
    await world.mission(author, { ...at(7), status: "cancelled" });
    await world.mission(author, { ...at(8), hiddenAt: new Date() });
    expect((await profile()).items.map((one) => one.id)).toEqual(ids.slice(1).reverse());
    for (const id of [randomUUID(), "nobody"]) {
      await world.refused(world.call(null, "GET", `/users/${id}/missions`), 404, "user_not_found");
    }
  });

  it("fills the two dates from what is known, once", async () => {
    const id = await world.mission(author);
    await world.join(author, alice, id);
    const migration = readFileSync(
      path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        "../../drizzle/0057_mission_answer_times.sql",
      ),
      "utf8",
    );
    const client = await world.pool.connect();
    const read = async () =>
      (
        await client.query(
          "SELECT applied_at = created_at AS applied, first_answered_at = decided_at AS answered FROM mission_applications",
        )
      ).rows;
    try {
      // On a copy of the table, as it was before: the real one serves other tests.
      await client.query("BEGIN");
      await client.query("CREATE SCHEMA before_slice_10");
      await client.query(
        "CREATE TABLE before_slice_10.mission_applications AS SELECT id, created_at, decided_at FROM public.mission_applications WHERE applicant_id = $1",
        [alice.id],
      );
      await client.query("SET LOCAL search_path TO before_slice_10");
      await client.query(migration);
      expect(await read()).toEqual([{ applied: true, answered: true }]);
      await client.query("UPDATE mission_applications SET first_answered_at = NULL");
      await client.query(migration);
      expect(await read()).toEqual([{ applied: true, answered: null }]);
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });
});
