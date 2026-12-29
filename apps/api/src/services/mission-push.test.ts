/** Missions, slice 6 (Docs/product/missions.md): push notifications. */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import type { MissionPushPayload, UpdateUserMeResponse } from "@allaboard/types";
import type { AppDatabase } from "../db/client";
import { missionApplications, missions, pushSubscriptions } from "../db/schema";
import { openMissionWorld, type MissionWorld, type User } from "../test/missions-harness";
import {
  MISSION_PUSH_INTERVAL_MS,
  notifyMission,
  resetMissionPushForTests,
  type MissionPushInput,
} from "./mission-push";
import { setPushSenderForTests, type PushResult } from "./push";

describe.skipIf(!process.env.DATABASE_URL)("missions: push notifications (database)", () => {
  let world: MissionWorld;
  let author: User;
  let alice: User;
  /** What each browser received, by owner. */
  let sent: { to: string; payload: MissionPushPayload }[];
  let owners: Map<string, string>;
  let answer: PushResult;

  beforeAll(async () => {
    world = await openMissionWorld();
  }, 60_000);
  beforeEach(async () => {
    sent = [];
    owners = new Map();
    answer = "sent";
    resetMissionPushForTests();
    setPushSenderForTests({
      async send(target, body) {
        if (answer !== "sent") return answer;
        sent.push({
          to: owners.get(target.endpoint)!,
          payload: JSON.parse(body) as MissionPushPayload,
        });
        return "sent";
      },
    });
    [author, alice] = [await world.user("author", "mentor"), await world.user("alice")];
    await subscribe(author, "author");
    await subscribe(alice, "alice");
  });
  afterEach(() => setPushSenderForTests(undefined));
  afterAll(() => world?.close());

  async function subscribe(user: User, name: string) {
    const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
    owners.set(endpoint, name);
    await world.db
      .insert(pushSubscriptions)
      .values({ userId: user.id, endpoint, p256dh: "BPub", auth: "secret" });
  }
  /** Pushes leave after the reply: wait for them, then make sure no other follows. */
  async function received(expected: number) {
    await vi.waitFor(() => expect(sent).toHaveLength(expected), { timeout: 3000 });
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(sent).toHaveLength(expected);
    return sent.map(({ to, payload }) => [to, payload.event]);
  }
  const deliver = (id: string, applicationId: string, deliverableUrl: string | null) =>
    world.ok(
      world.call(alice, "PATCH", `/missions/${id}/applications/${applicationId}`, {
        deliverableUrl,
      }),
    );

  it("tells the right person at each step, and nothing private", async () => {
    const title = `Booking form ${world.run}`;
    const id = await world.mission(author, { title });
    const application = await world.apply(alice, id);
    expect(await received(1)).toEqual([["author", "application"]]);
    await world.ok(world.deciding(author, id, application, "accepted"));
    expect((await received(2)).at(-1)).toEqual(["alice", "answer"]);
    await deliver(id, application, "https://github.com/allaboard/web/pull/1");
    expect((await received(3)).at(-1)).toEqual(["author", "deliverable"]);
    await world.ok(world.validating(author, id, application, { comment: "Careful work." }));
    expect((await received(4)).at(-1)).toEqual(["alice", "validated"]);

    const about = { type: "mission", missionId: id, missionTitle: title, url: "/dashboard/missions" };
    expect(sent.map((one) => one.payload)).toEqual([
      { ...about, event: "application", actorName: `alice ${world.run}` },
      { ...about, event: "answer" },
      { ...about, event: "deliverable", actorName: `alice ${world.run}` },
      { ...about, event: "validated" },
    ]);
    const all = JSON.stringify(sent);
    for (const secret of ["I build forms.", "Careful work.", "pull/1"]) {
      expect(all).not.toContain(secret);
    }
  });

  it("does not say whether an answer is a yes or a no", async () => {
    const payloads: string[] = [];
    for (const decision of ["accepted", "rejected"] as const) {
      resetMissionPushForTests();
      sent = [];
      const id = await world.mission(author, { title: "Same title" });
      const application = await world.apply(alice, id);
      await world.ok(world.deciding(author, id, application, decision));
      await received(2);
      payloads.push(JSON.stringify(sent[1]!.payload).replace(id, "id"));
    }
    expect(payloads[0]).toBe(payloads[1]);
  });

  it("stays quiet when nothing changed", async () => {
    const id = await world.mission(author);
    const application = await world.join(author, alice, id);
    await deliver(id, application, "https://allaboard.fr/demo");
    await received(3);
    const [before] = await world.db
      .select()
      .from(missionApplications)
      .where(eq(missionApplications.id, application));
    resetMissionPushForTests();
    await world.ok(world.deciding(author, id, application, "accepted"));
    await deliver(id, application, "https://allaboard.fr/demo");
    await deliver(id, application, null);
    await received(3);
    // Nor does the same answer count as a new one in the sidebar.
    const [after] = await world.db
      .select()
      .from(missionApplications)
      .where(eq(missionApplications.id, application));
    expect(after!.decidedAt).toEqual(before!.decidedAt);
  });

  it("follows the option of the profile, on at first", async () => {
    const me = async (body: Record<string, unknown>) =>
      (await world.ok<UpdateUserMeResponse>(world.call(author, "PATCH", "/users/me", body))).item;
    expect((await me({ headline: "Mentor" })).notifyOnMission).toBe(true);
    expect((await me({ notifyOnMission: false })).notifyOnMission).toBe(false);
    const id = await world.mission(author);
    const application = await world.apply(alice, id);
    await world.ok(world.deciding(author, id, application, "accepted"));
    // Alice kept hers on.
    expect(await received(1)).toEqual([["alice", "answer"]]);
  });

  it("never makes the action fail", async () => {
    setPushSenderForTests({
      async send() {
        throw new Error("push service down");
      },
    });
    const id = await world.mission(author);
    await world.apply(alice, id);
    expect((await world.read(author, id)).applicationCount).toBe(1);
  });

  describe("decides", () => {
    let input: MissionPushInput;
    const t0 = Date.now();
    const notify = (now = t0, more: Partial<MissionPushInput> = {}) =>
      notifyMission(world.db as unknown as AppDatabase, { ...input, ...more }, now);

    beforeEach(async () => {
      input = {
        event: "application",
        mission: { id: await world.mission(author), title: "Booking form", hiddenAt: null },
        recipientId: author.id,
        actor: { id: alice.id, name: "Alice" },
      };
    });

    it("one push every 15 minutes per person, mission and event", async () => {
      expect(await notify()).toBe("sent");
      expect(await notify(t0 + MISSION_PUSH_INTERVAL_MS - 1)).toBe("throttled");
      expect(await notify(t0 + 1, { event: "deliverable" })).toBe("sent");
      expect(
        await notify(t0 + 1, { mission: { ...input.mission, id: await world.mission(author) } }),
      ).toBe("sent");
      expect(await notify(t0 + MISSION_PUSH_INTERVAL_MS)).toBe("sent");
      expect(sent).toHaveLength(4);
    });

    it("nothing for a hidden mission, or when either one blocked the other", async () => {
      expect(await notify(t0, { mission: { ...input.mission, hiddenAt: new Date() } })).toBe(
        "hidden",
      );
      await world.ok(world.call(author, "POST", `/users/${alice.id}/block`));
      expect(await notify()).toBe("blocked");
      expect(await notify(t0, { recipientId: alice.id, actor: { id: author.id, name: "" } })).toBe(
        "blocked",
      );
      expect(sent).toHaveLength(0);
    });

    it("nothing without a browser or a key, and does not hold back the next one", async () => {
      await world.db.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, author.id));
      expect(await notify()).toBe("no_subscription");
      await subscribe(author, "author");
      expect(await notify()).toBe("sent");
      setPushSenderForTests(null);
      expect(await notify(t0 + 2 * MISSION_PUSH_INTERVAL_MS)).toBe("off");
    });

    it("forgets a browser that left", async () => {
      answer = "gone";
      await notify();
      expect(
        await world.db
          .select()
          .from(pushSubscriptions)
          .where(eq(pushSubscriptions.userId, author.id)),
      ).toEqual([]);
    });
  });

  it("keeps quiet for a mission hidden in the meantime", async () => {
    const id = await world.mission(author);
    const application = await world.join(author, alice, id);
    await received(2);
    await world.db.update(missions).set({ hiddenAt: new Date() }).where(eq(missions.id, id));
    await deliver(id, application, "https://allaboard.fr/demo");
    await received(2);
  });
});
