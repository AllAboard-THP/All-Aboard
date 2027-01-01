/** Missions, slice 8 (Docs/product/missions.md): alerts about new missions. */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import type {
  MeBadgesResponse,
  MissionAlertReachResponse,
  MissionAlertsResponse,
  MissionPushPayload,
  MissionResponse,
  MissionsResponse,
} from "@allaboard/types";
import type { AppDatabase } from "../db/client";
import { missions, missionSkillAlerts, pushSubscriptions, skills } from "../db/schema";
import {
  MISSION_ALERTS_PER_DAY,
  notifyMission,
  resetMissionPushForTests,
} from "../services/mission-push";
import { setPushSenderForTests, type PushSender } from "../services/push";
import { openMissionWorld, type MissionWorld, type User } from "../test/missions-harness";

type Skill = Awaited<ReturnType<MissionWorld["skill"]>>;

describe.skipIf(!process.env.DATABASE_URL)("missions: alerts by skill (database)", () => {
  let world: MissionWorld;
  let author: User;
  let alice: User;
  let react: Skill;
  let docker: Skill;
  let ruby: Skill;
  let sent: { to: string; payload: MissionPushPayload }[];
  let owners: Map<string, string>;
  let sender: PushSender;

  beforeAll(async () => {
    world = await openMissionWorld();
  }, 60_000);
  beforeEach(async () => {
    sent = [];
    owners = new Map();
    resetMissionPushForTests();
    sender = {
      async send(target, body) {
        sent.push({
          to: owners.get(target.endpoint)!,
          payload: JSON.parse(body) as MissionPushPayload,
        });
        return "sent";
      },
    };
    setPushSenderForTests(sender);
    // Fresh skills: an alert of another test must not answer here.
    const id = randomUUID();
    [react, docker, ruby] = await Promise.all([
      world.skill(`react-${id}`),
      world.skill(`docker-${id}`),
      world.skill(`ruby-${id}`),
    ]);
    [author, alice] = await Promise.all([member("author", "mentor"), member("alice")]);
  });
  afterEach(() => setPushSenderForTests(undefined));
  afterAll(() => world?.close());

  async function member(name: string, role: "student" | "mentor" = "student") {
    const user = await world.user(name, role);
    const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
    owners.set(endpoint, name);
    await world.db
      .insert(pushSubscriptions)
      .values({ userId: user.id, endpoint, p256dh: "BPub", auth: "secret" });
    return user;
  }
  const alert = (who: User, skill: Skill, on = true) =>
    world.ok(world.call(who, on ? "PUT" : "DELETE", `/me/mission-alerts/${skill.id}`));
  const alertsOf = async (who: User) =>
    (
      await world.ok<MissionAlertsResponse>(world.call(who, "GET", "/me/mission-alerts"))
    ).items.map((one) => one.id);
  /** Through the API: only a published mission is announced. */
  const publish = async (wanted: Skill[], title = "Booking form") =>
    (
      await world.ok<MissionResponse>(
        world.call(author, "POST", "/missions", {
          kind: "freelance",
          title,
          description: "An accessible booking form, with tests.",
          places: 1,
          skillIds: wanted.map((one) => one.id),
        }),
      )
    ).item.id;
  /** Pushes leave after the reply: wait for them, then make sure no other follows. */
  async function told(expected: number) {
    await vi.waitFor(() => expect(sent).toHaveLength(expected), { timeout: 3000 });
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(sent).toHaveLength(expected);
    return sent.map((one) => one.to).sort();
  }
  const count = async (who: User) =>
    (await world.ok<MeBadgesResponse>(world.call(who, "GET", "/me/badges"))).missionAlerts;
  const fresh = async (who: User, query = "") =>
    (await world.ok<MissionsResponse>(world.call(who, "GET", `/missions${query}`))).items
      .filter((one) => one.isNew)
      .map((one) => one.id);
  const open = (who: User) => world.ok(world.call(who, "POST", "/me/mission-alerts/seen"));

  describe("turning an alert on and off", () => {
    it("changes nothing the second time, and stays private", async () => {
      await alert(alice, react);
      await alert(alice, react);
      await alert(alice, docker);
      expect((await alertsOf(alice)).sort()).toEqual([react.id, docker.id].sort());
      expect(await alertsOf(author)).toEqual([]);
      await alert(alice, react, false);
      await alert(alice, react, false);
      expect(await alertsOf(alice)).toEqual([docker.id]);
      for (const [method, url] of [
        ["GET", "/me/mission-alerts"],
        ["PUT", `/me/mission-alerts/${react.id}`],
        ["POST", "/me/mission-alerts/seen"],
      ] as const) {
        expect((await world.call(null, method, url)).statusCode).toBe(401);
      }
    });

    it("knows the skills of the catalogue only", async () => {
      for (const id of [randomUUID(), "react"]) {
        await world.refused(
          world.call(alice, "PUT", `/me/mission-alerts/${id}`),
          404,
          "skill_not_found",
        );
      }
      await alert(alice, react);
      await world.db.update(skills).set({ active: false }).where(eq(skills.id, react.id));
      // Retired: not listed any more, not to turn on, but still possible to turn off.
      expect(await alertsOf(alice)).toEqual([]);
      await world.refused(
        world.call(alice, "PUT", `/me/mission-alerts/${react.id}`),
        404,
        "skill_not_found",
      );
      await alert(alice, react, false);
      expect(
        await world.db
          .select()
          .from(missionSkillAlerts)
          .where(eq(missionSkillAlerts.userId, alice.id)),
      ).toEqual([]);
    });
  });

  describe("the push", () => {
    it("leaves once per member, with the skills they wanted", async () => {
      const [bob, carol] = await Promise.all([member("bob"), member("carol")]);
      await alert(alice, react);
      await alert(alice, docker);
      await alert(alice, ruby);
      await alert(bob, docker);
      await alert(carol, ruby);
      const id = await publish([react, docker], "Booking form");
      expect(await told(2)).toEqual(["alice", "bob"]);
      const payload = (who: string) => sent.find((one) => one.to === who)!.payload;
      expect(payload("alice")).toEqual({
        type: "mission",
        missionId: id,
        missionTitle: "Booking form",
        event: "published",
        skills: [docker.label, react.label],
        url: `/missions/${id}`,
      });
      expect(payload("bob").skills).toEqual([docker.label]);
    });

    it("does not go to the author, to someone blocked, or to someone who turned pushes off", async () => {
      const [blocked, blocker, quiet] = await Promise.all([
        member("blocked"),
        member("blocker"),
        member("quiet"),
      ]);
      for (const who of [author, blocked, blocker, quiet]) await alert(who, react);
      await world.ok(world.call(author, "POST", `/users/${blocked.id}/block`));
      await world.ok(world.call(blocker, "POST", `/users/${author.id}/block`));
      await world.ok(world.call(quiet, "PATCH", "/users/me", { notifyOnMission: false }));
      await publish([react]);
      await told(0);
      // The option stops the pushes only.
      expect(await Promise.all([author, blocked, blocker, quiet].map(count))).toEqual([0, 0, 0, 1]);
    });

    it("leaves when a mission is published, not when it changes", async () => {
      await alert(alice, react);
      const id = await publish([docker]);
      const change = (body: Record<string, unknown>) =>
        world.ok(world.call(author, "PATCH", `/missions/${id}`, body));
      await change({ skillIds: [react.id] });
      await change({ status: "in_progress" });
      await change({ status: "open" });
      const admin = await world.user("admin", "admin");
      await world.ok(world.call(admin, "PUT", `/admin/missions/${id}/hidden`));
      await world.ok(world.call(admin, "DELETE", `/admin/missions/${id}/hidden`));
      await publish([]);
      await told(0);
    });

    it("stops after three in a day, and the count goes on", async () => {
      await alert(alice, react);
      for (let index = 0; index < MISSION_ALERTS_PER_DAY + 1; index += 1) {
        await publish([react], `Mission ${index}`);
        await vi.waitFor(
          () => expect(sent).toHaveLength(Math.min(index + 1, MISSION_ALERTS_PER_DAY)),
          { timeout: 3000 },
        );
      }
      await told(MISSION_ALERTS_PER_DAY);
      expect(await count(alice)).toBe(MISSION_ALERTS_PER_DAY + 1);
    });

    it("starts again a day later, and never holds back an answer", async () => {
      const t0 = Date.now();
      const notify = (now: number, event: "published" | "answer" = "published") =>
        notifyMission(
          world.db as unknown as AppDatabase,
          {
            event,
            mission: { id: randomUUID(), title: "Booking form", hiddenAt: null },
            recipientId: alice.id,
            actor: { id: author.id, name: "" },
          },
          now,
        );
      const day = 24 * 60 * 60 * 1000;
      expect([await notify(t0), await notify(t0 + 1), await notify(t0 + 2)]).toEqual([
        "sent",
        "sent",
        "sent",
      ]);
      expect(await notify(t0 + day - 1)).toBe("daily_limit");
      expect(await notify(t0 + day - 1, "answer")).toBe("sent");
      expect(await notify(t0 + day)).toBe("sent");
      expect(await notify(t0 + day)).toBe("daily_limit");
    });

    it("does not count an alert that no browser could receive", async () => {
      await world.db.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, alice.id));
      await alert(alice, react);
      for (let index = 0; index < 4; index += 1) await publish([react], `Mission ${index}`);
      await told(0);
      const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
      owners.set(endpoint, "alice");
      await world.db
        .insert(pushSubscriptions)
        .values({ userId: alice.id, endpoint, p256dh: "BPub", auth: "secret" });
      await publish([react], "One more");
      expect(await told(1)).toEqual(["alice"]);
    });

    it("never delays or breaks a publication", async () => {
      await alert(alice, react);
      let release = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      sender.send = async () => {
        await held;
        throw new Error("push service down");
      };
      const id = await publish([react]);
      expect((await world.read(author, id)).status).toBe("open");
      release();
      expect(await count(alice)).toBe(1);
    });
  });

  describe("in the app", () => {
    it("counts what is newer than the alert and than the last visit", async () => {
      const day = 24 * 60 * 60 * 1000;
      const at = (days: number) => ({ createdAt: new Date(Date.now() + days * day) });
      await world.mission(author, { skillIds: [react.id], ...at(-1) });
      await alert(alice, react);
      await alert(alice, docker);
      expect(await count(alice)).toBe(0);

      const both = await publish([react, docker]);
      const other = await publish([ruby]);
      expect(await count(alice)).toBe(1);
      expect(await fresh(alice)).toEqual([both]);
      expect(await fresh(alice, `?skill=${ruby.slug}`)).toEqual([]);
      expect(await fresh(author)).toEqual([]);

      await open(alice);
      expect([await count(alice), await fresh(alice)]).toEqual([0, []]);
      const next = await publish([docker]);
      expect([await count(alice), await fresh(alice)]).toEqual([1, [next]]);
      await alert(alice, docker, false);
      expect(await count(alice)).toBe(0);
      expect(other).toBeTruthy();
    });

    it("leaves out what the member cannot apply to, or already did", async () => {
      await alert(alice, react);
      const id = await publish([react]);
      const set = (values: Partial<typeof missions.$inferInsert>) =>
        world.db.update(missions).set(values).where(eq(missions.id, id));
      expect(await count(alice)).toBe(1);
      for (const [closed, reopened] of [
        [{ status: "in_progress" as const }, { status: "open" as const }],
        [{ status: "cancelled" as const }, { status: "open" as const }],
        [{ hiddenAt: new Date() }, { hiddenAt: null }],
        [{ endsAt: new Date(Date.UTC(2020, 0, 1)) }, { endsAt: null }],
      ]) {
        await set(closed);
        expect(await count(alice), JSON.stringify(closed)).toBe(0);
        await set(reopened);
        expect(await count(alice)).toBe(1);
      }
      // Its only place is taken, then free again.
      const bob = await member("bob");
      await world.join(author, bob, id);
      expect(await count(alice)).toBe(0);
      await world.ok(world.call(bob, "DELETE", `/missions/${id}/applications/mine`));
      expect(await count(alice)).toBe(1);
      await world.apply(alice, id);
      expect(await count(alice)).toBe(0);
    });
  });

  describe("what the author reads", () => {
    const reach = (who: User, wanted: string[]) =>
      world.call(who, "GET", `/missions/alert-reach?skillIds=${wanted.join(",")}`);

    it("is the number of members, each one once, from 5", async () => {
      const crowd = await Promise.all(
        Array.from({ length: 5 }, (_, index) => world.user(`crowd-${index}`)),
      );
      await alert(author, react);
      for (const who of crowd.slice(0, 4)) await alert(who, react);
      await alert(crowd[0]!, docker);
      // Four people, and the author themself.
      expect(await world.ok(reach(author, [react.id, docker.id]))).toEqual({});
      await alert(crowd[4]!, docker);
      expect(
        await world.ok<MissionAlertReachResponse>(reach(author, [react.id, docker.id])),
      ).toEqual({ members: 5 });
      expect(await world.ok(reach(author, [react.id]))).toEqual({});
      expect(await world.ok(reach(author, []))).toEqual({});
    });

    it("is for mentors and admins, and for real skills", async () => {
      await world.refused(reach(alice, [react.id]), 403, "mentor_only");
      const admin = await world.user("admin", "admin");
      expect(await world.ok(reach(admin, [react.id]))).toEqual({});
      await world.refused(reach(author, ["react"]), 400, "invalid_query");
      await world.refused(
        reach(author, Array.from({ length: 11 }, () => randomUUID())),
        400,
        "invalid_query",
      );
      expect((await world.call(null, "GET", "/missions/alert-reach")).statusCode).toBe(401);
    });
  });
});
