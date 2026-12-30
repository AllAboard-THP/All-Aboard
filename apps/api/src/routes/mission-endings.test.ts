/** Missions, slice 7 (Docs/product/missions.md): deleting, closing, leaving. */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import type {
  MeBadgesResponse,
  MissionPushPayload,
  MyMissionApplicationsResponse,
  MyMissionsResponse,
} from "@allaboard/types";
import { missions, pushSubscriptions } from "../db/schema";
import { resetMissionPushForTests } from "../services/mission-push";
import { setPushSenderForTests } from "../services/push";
import { openMissionWorld, type MissionWorld, type User } from "../test/missions-harness";

describe.skipIf(!process.env.DATABASE_URL)("missions: endings (database)", () => {
  let world: MissionWorld;
  let author: User;
  let alice: User;
  let bob: User;
  /** What each browser received: owner and payload. */
  let sent: { to: string; payload: MissionPushPayload }[];
  let owners: Map<string, string>;

  beforeAll(async () => {
    world = await openMissionWorld();
  }, 60_000);
  beforeEach(async () => {
    sent = [];
    owners = new Map();
    resetMissionPushForTests();
    setPushSenderForTests({
      async send(target, body) {
        sent.push({
          to: owners.get(target.endpoint)!,
          payload: JSON.parse(body) as MissionPushPayload,
        });
        return "sent";
      },
    });
    [author, alice, bob] = await Promise.all([
      member("author", "mentor"),
      member("alice"),
      member("bob"),
    ]);
  });
  afterEach(() => setPushSenderForTests(undefined));
  afterAll(() => world?.close());

  /** Someone with a browser that takes pushes. */
  async function member(name: string, role: "student" | "mentor" = "student") {
    const user = await world.user(name, role);
    const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
    owners.set(endpoint, name);
    await world.db
      .insert(pushSubscriptions)
      .values({ userId: user.id, endpoint, p256dh: "BPub", auth: "secret" });
    return user;
  }
  /** Pushes leave after the reply. Waits for those of `event`, and makes sure no other follows. */
  async function told(event: MissionPushPayload["event"], expected: number) {
    const ours = () => sent.filter((one) => one.payload.event === event);
    await vi.waitFor(() => expect(ours()).toHaveLength(expected), { timeout: 3000 });
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(ours()).toHaveLength(expected);
    return ours()
      .map((one) => one.to)
      .sort();
  }
  /**
   * Sends a request while another action holds the mission and is not finished:
   * the two always cross, which chance alone rarely does.
   */
  async function during<T>(id: string, sql: string, value: string, request: () => PromiseLike<T>) {
    const client = await world.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT id FROM missions WHERE id = $1 FOR UPDATE", [id]);
      await client.query(sql, [value]);
      const answer = Promise.resolve(request());
      // Long enough for the request to reach the mission and wait for it.
      await new Promise((resolve) => setTimeout(resolve, 250));
      await client.query("COMMIT");
      return await answer;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  const setStatus = (id: string, status: string) =>
    world.call(author, "PATCH", `/missions/${id}`, { status });
  const remove = (id: string) => world.call(author, "DELETE", `/missions/${id}`);
  const leave = (who: User, id: string) =>
    world.call(who, "DELETE", `/missions/${id}/applications/mine`);
  const news = async (who: User) =>
    (await world.ok<MeBadgesResponse>(world.call(who, "GET", "/me/badges"))).missionAnswers;
  const board = async (id: string) =>
    (await world.ok<MyMissionsResponse>(world.call(author, "GET", "/me/missions"))).items.find(
      (one) => one.mission.id === id,
    )!;

  describe("deleting", () => {
    it("is refused with a participant, and possible with applications that wait", async () => {
      const id = await world.mission(author);
      await world.join(author, alice, id);
      await world.refused(remove(id), 409, "mission_has_participants");
      expect((await board(id)).applications).toHaveLength(1);
      // Alice leaves: nobody's work is lost any more.
      await world.ok(leave(alice, id));
      await world.apply(bob, id);
      await world.ok(remove(id));
      await world.refused(world.call(bob, "GET", `/missions/${id}`), 404, "mission_not_found");
    });

    it("still answers first that somebody was validated", async () => {
      const id = await world.mission(author);
      const application = await world.join(author, alice, id);
      await world.ok(world.validating(author, id, application));
      await world.refused(remove(id), 409, "mission_has_certifications");
    });

    it("waits for an answer being given, and never loses someone just accepted", async () => {
      const id = await world.mission(author);
      const application = await world.apply(alice, id);
      const removed = await during(
        id,
        "UPDATE mission_applications SET status = 'accepted' WHERE id = $1",
        application,
        () => remove(id),
      );
      expect([removed.statusCode, JSON.parse(removed.payload)]).toEqual([
        409,
        { error: "mission_has_participants" },
      ]);
    });
  });

  describe("cancelling and completing", () => {
    /** One applicant in each situation. */
    async function everyone(id: string) {
      const [waiting, chosen, refused, validated, gone] = await Promise.all(
        ["waiting", "chosen", "refused", "validated", "gone"].map((name) => member(name)),
      );
      await world.apply(waiting!, id);
      await world.join(author, chosen!, id);
      await world.ok(
        world.deciding(author, id, await world.apply(refused!, id), "rejected"),
      );
      await world.apply(gone!, id);
      await world.ok(leave(gone!, id));
      // Last: the first validation starts the mission, which closes applications.
      await world.ok(world.validating(author, id, await world.join(author, validated!, id)));
      const people = [waiting!, chosen!, refused!, validated!, gone!];
      for (const who of people) {
        await world.ok(world.call(who, "POST", "/me/mission-applications/seen"));
      }
      return people;
    }

    for (const [status, event] of [
      ["cancelled", "cancelled"],
      ["completed", "closed"],
    ] as const) {
      it(`${status}: tells who waits and who is not validated, and nobody else`, async () => {
        const id = await world.mission(author, { places: 5, title: "Booking form" });
        const people = await everyone(id);
        expect(await Promise.all(people.map(news))).toEqual([0, 0, 0, 0, 0]);

        await world.ok(setStatus(id, status));
        expect(await told(event, 2)).toEqual(["chosen", "waiting"]);
        expect(sent.at(-1)!.payload).toEqual({
          type: "mission",
          missionId: id,
          missionTitle: "Booking form",
          event,
          url: "/dashboard/missions",
        });
        expect(await Promise.all(people.map(news))).toEqual([1, 1, 0, 0, 0]);

        // Read once, the application that waited included.
        for (const who of people.slice(0, 2)) {
          const mine = () =>
            world.ok<MyMissionApplicationsResponse>(
              world.call(who, "GET", "/me/mission-applications"),
            );
          expect((await mine()).items[0]!.application.unseen).toBe(true);
          await world.ok(world.call(who, "POST", "/me/mission-applications/seen"));
          expect((await mine()).items[0]!.application.unseen).toBeUndefined();
          expect(await news(who)).toBe(0);
        }
      });
    }

    it("tells once, and nobody reopens it", async () => {
      const id = await world.mission(author);
      await world.apply(alice, id);
      const both = await Promise.all([setStatus(id, "cancelled"), setStatus(id, "cancelled")]);
      expect(both.map((res) => res.statusCode).sort()).toEqual([200, 409]);
      await told("cancelled", 1);
      await world.refused(setStatus(id, "open"), 409, "mission_closed");
    });

    it("refuses to accept someone while the mission is being cancelled", async () => {
      const id = await world.mission(author);
      const application = await world.apply(alice, id);
      const accepted = await during(
        id,
        "UPDATE missions SET status = 'cancelled', closed_at = now() WHERE id = $1",
        id,
        () => world.deciding(author, id, application, "accepted"),
      );
      expect([accepted.statusCode, JSON.parse(accepted.payload)]).toEqual([
        409,
        { error: "mission_closed" },
      ]);
    });

    it("tells a long list of people, each one once", async () => {
      const id = await world.mission(author);
      const crowd = await Promise.all(
        Array.from({ length: 12 }, (_, index) => member(`crowd-${index}`)),
      );
      await Promise.all(crowd.map((who) => world.apply(who, id)));
      await world.ok(setStatus(id, "completed"));
      expect(new Set(await told("closed", 12)).size).toBe(12);
    });

    it("keeps quiet for missions closed before, and for hidden ones", async () => {
      const old = await world.mission(author);
      await world.apply(alice, old);
      await world.db.update(missions).set({ status: "completed" }).where(eq(missions.id, old));
      expect(await news(alice)).toBe(0);

      const hidden = await world.mission(author);
      await world.apply(alice, hidden);
      await world.db.update(missions).set({ hiddenAt: new Date() }).where(eq(missions.id, hidden));
      await world.ok(setStatus(hidden, "cancelled"));
      await told("cancelled", 0);
      expect(await news(alice)).toBe(0);
    });

    it("does not tell anyone when the mission only starts or changes", async () => {
      const id = await world.mission(author);
      await world.join(author, alice, id);
      await world.ok(setStatus(id, "in_progress"));
      await world.ok(world.call(author, "PATCH", `/missions/${id}`, { title: "Another title" }));
      await told("closed", 0);
      await told("cancelled", 0);
    });
  });

  describe("a participant who leaves", () => {
    it("stays on the board, frees their place, and the author is told", async () => {
      const id = await world.mission(author, { places: 1, title: "Booking form" });
      await world.join(author, alice, id);
      await world.ok(leave(alice, id));
      expect(await told("left", 1)).toEqual(["author"]);
      expect(sent.at(-1)!.payload).toMatchObject({
        event: "left",
        actorName: `alice ${world.run}`,
        url: "/dashboard/missions",
      });
      const { mission, applications } = await board(id);
      expect(mission).toMatchObject({ acceptedCount: 0, applicationsOpen: true });
      expect(applications).toHaveLength(1);
      expect(applications[0]).toMatchObject({
        status: "withdrawn",
        leftAt: expect.any(String),
        applicant: { id: alice.id },
      });
      expect(applications[0]!.proofs).toBeUndefined();

      // Back again: an ordinary application, without the old date.
      await world.apply(alice, id);
      const [again] = (await board(id)).applications;
      expect(again!.status).toBe("pending");
      expect(again!.leftAt).toBeUndefined();
    });

    it("says nothing of an application that was only waiting", async () => {
      const id = await world.mission(author);
      await world.apply(alice, id);
      await world.ok(leave(alice, id));
      await told("left", 0);
      expect((await board(id)).applications).toEqual([]);
    });

    it("does not disturb the author of a mission that is over", async () => {
      const id = await world.mission(author);
      await world.join(author, alice, id);
      await world.ok(setStatus(id, "cancelled"));
      await world.ok(leave(alice, id));
      await told("left", 0);
      expect((await board(id)).applications[0]!.leftAt).toBeDefined();
    });

    it("never ends up accepted after leaving", async () => {
      for (let round = 0; round < 6; round += 1) {
        const id = await world.mission(author);
        const application = await world.apply(alice, id);
        const [accepted, left] = await Promise.all([
          world.deciding(author, id, application, "accepted"),
          leave(alice, id),
        ]);
        expect(left.statusCode).toBe(204);
        expect([200, 409]).toContain(accepted.statusCode);
        expect((await world.read(author, id)).acceptedCount).toBe(0);
        // Accepted first, then gone: the author keeps a trace of it.
        expect((await board(id)).applications).toHaveLength(accepted.statusCode === 200 ? 1 : 0);
      }
    });
  });
});
