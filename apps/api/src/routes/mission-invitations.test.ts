/** Missions, slice 11 (Docs/product/missions.md): inviting past participants. */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import type {
  MeBadgesResponse,
  MissionInvitationsResponse,
  MissionPushPayload,
  MyMissionInvitationsResponse,
  MyMissionsResponse,
} from "@allaboard/types";
import {
  experienceCertifications,
  missionApplications,
  missionInvitations,
  missions,
  pushSubscriptions,
} from "../db/schema";
import { MISSION_INVITATIONS_PER_DAY } from "../lib/mission-invitations";
import { resetMissionPushForTests } from "../services/mission-push";
import { setPushSenderForTests } from "../services/push";
import { openMissionWorld, type MissionWorld, type User } from "../test/missions-harness";

const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);

describe.skipIf(!process.env.DATABASE_URL)("missions: invitations (database)", () => {
  let world: MissionWorld;
  let author: User;
  let alice: User;
  let bob: User;
  let sent: { to: string; payload: MissionPushPayload }[];

  beforeAll(async () => {
    world = await openMissionWorld();
  }, 60_000);
  beforeEach(async () => {
    sent = [];
    resetMissionPushForTests();
    setPushSenderForTests({
      async send(target, body) {
        const payload = JSON.parse(body) as MissionPushPayload;
        sent.push({ to: target.endpoint.split("/").at(-1)!, payload });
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

  async function member(name: string, role: "student" | "mentor" | "admin" = "student") {
    const user = await world.user(name, role);
    await world.db.insert(pushSubscriptions).values({
      userId: user.id,
      endpoint: `https://fcm.googleapis.com/fcm/send/${user.id}`,
      p256dh: "BPub",
      auth: "secret",
    });
    return user;
  }
  type MissionValues = Partial<typeof missions.$inferInsert>;
  type ApplicationValues = Partial<typeof missionApplications.$inferInsert>;

  /** They took part in another mission of the author, `days` ago. */
  async function tookPart(
    who: User,
    { days = 30, validated = false, mission = {}, application = {} }: {
      days?: number;
      validated?: boolean;
      mission?: MissionValues;
      application?: ApplicationValues;
    } = {},
  ) {
    const missionId = await world.mission(author, { status: "completed", ...mission });
    const [row] = await world.db
      .insert(missionApplications)
      .values({
        missionId,
        applicantId: who.id,
        message: "Hello.",
        status: "accepted",
        decidedAt: daysAgo(days),
        // They read that answer long ago: only what is new counts here.
        seenAt: new Date(),
        ...application,
      })
      .returning({ id: missionApplications.id });
    if (validated) {
      await world.db.insert(experienceCertifications).values({
        missionId,
        applicationId: row!.id,
        recipientId: who.id,
        attesterId: author.id,
      });
    }
    return missionId;
  }
  const inviting = (id: string, who: { id: string }, by: User = author) =>
    world.call(by, "POST", `/missions/${id}/invitations`, { userId: who.id });
  const invite = (id: string, who: User) => world.ok(inviting(id, who));
  const answering = (who: User, id: string, status: "accepted" | "declined") =>
    world.call(who, "PATCH", `/missions/${id}/invitations/mine`, { status });
  const page = (id: string, who: User = author) =>
    world.ok<MissionInvitationsResponse>(world.call(who, "GET", `/missions/${id}/invitations`));
  const candidates = async (id: string) => (await page(id)).candidates.map((one) => one.person.id);
  const waiting = async (who: User) =>
    (
      await world.ok<MyMissionInvitationsResponse>(
        world.call(who, "GET", "/me/mission-invitations"),
      )
    ).items.map((one) => one.mission.id);
  const badges = (who: User) => world.ok<MeBadgesResponse>(world.call(who, "GET", "/me/badges"));
  const set = (id: string, values: MissionValues) =>
    world.db.update(missions).set(values).where(eq(missions.id, id));
  /** Pushes leave after the reply: one of the test before can still arrive. */
  async function told(event: MissionPushPayload["event"], expected: number) {
    const people = [author.id, alice.id, bob.id];
    const ours = () =>
      sent.filter((one) => one.payload.event === event && people.includes(one.to));
    await vi.waitFor(() => expect(ours()).toHaveLength(expected), { timeout: 3000 });
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(ours()).toHaveLength(expected);
    return ours();
  }

  describe("who can be invited", () => {
    it("is who took part before, latest first, each one once", async () => {
      await tookPart(alice, { days: 200, mission: { title: "First one" }, validated: true });
      await tookPart(bob, { days: 60, mission: { title: "Bob's one" }, validated: true });
      await tookPart(alice, { days: 10, mission: { title: "Latest one" } });
      const id = await world.mission(author);
      const { candidates: found, items, blocker } = await page(id);
      expect(found).toEqual([
        {
          person: { id: alice.id, displayName: `alice ${world.run}` },
          mission: { id: expect.any(String), title: "Latest one" },
          validated: false,
        },
        {
          person: { id: bob.id, displayName: `bob ${world.run}` },
          mission: { id: expect.any(String), title: "Bob's one" },
          validated: true,
        },
      ]);
      expect([items, blocker]).toEqual([[], undefined]);
    });

    it("leaves out who left, was not chosen, is blocked, or is already here", async () => {
      const names = ["left", "refused", "hidden", "blocked", "blocker", "here", "applied", "back"];
      const [left, refused, hidden, blocked, blocker, here, applied, back] = await Promise.all(
        names.map((name) => member(name)),
      );
      await tookPart(left!, { application: { status: "withdrawn", leftAt: new Date() } });
      await tookPart(refused!, { application: { status: "rejected" } });
      await tookPart(hidden!, { mission: { hiddenAt: new Date() } });
      for (const who of [blocked!, blocker!, here!, applied!, back!]) await tookPart(who);
      await world.ok(world.call(author, "POST", `/users/${blocked!.id}/block`));
      await world.ok(world.call(blocker!, "POST", `/users/${author.id}/block`));
      const id = await world.mission(author, { places: 5 });
      await world.join(author, here!, id);
      await world.apply(applied!, id);
      // Not selected for this one: the author can change their mind this way too.
      const application = await world.apply(back!, id);
      await world.ok(world.deciding(author, id, application, "rejected"));
      expect(await candidates(id)).toEqual([back!.id]);
      for (const who of [left!, refused!, hidden!, alice]) {
        await world.refused(inviting(id, who), 403, "not_a_past_participant");
      }
      for (const who of [blocked!, blocker!]) {
        await world.refused(inviting(id, who), 403, "blocked");
      }
      for (const who of [here!, applied!]) {
        await world.refused(inviting(id, who), 409, "person_already_applied");
      }
    });

    it("says why nobody can be invited any more", async () => {
      await tookPart(alice);
      for (const [values, blocker] of [
        [{ status: "completed" }, "mission_closed"],
        [{ status: "cancelled" }, "mission_closed"],
        [{ hiddenAt: new Date() }, "mission_hidden"],
        [{ endsAt: daysAgo(3) }, "mission_ended"],
      ] as const) {
        const id = await world.mission(author, values);
        expect(await page(id)).toEqual({ items: [], candidates: [], blocker });
        await world.refused(inviting(id, alice), 409, blocker);
      }
      const full = await world.mission(author, { places: 1 });
      await world.join(author, bob, full);
      expect((await page(full)).blocker).toBe("mission_full");
      await world.refused(inviting(full, alice), 409, "mission_full");
    });

    it("is decided by the author alone", async () => {
      await tookPart(alice);
      const id = await world.mission(author);
      await world.refused(inviting(id, alice, bob), 403, "forbidden");
      await world.refused(world.call(bob, "GET", `/missions/${id}/invitations`), 403, "forbidden");
      await world.refused(inviting(randomUUID(), alice), 404, "mission_not_found");
      await world.refused(inviting(id, { id: randomUUID() }), 403, "not_a_past_participant");
      await world.refused(inviting(id, author), 403, "not_a_past_participant");
      await world.refused(inviting(id, { id: "alice" }), 400, "invalid_body");
      expect((await world.call(null, "GET", `/missions/${id}/invitations`)).statusCode).toBe(401);
      // An admin reads what happened, not whom the author could invite.
      await invite(id, alice);
      const seen = await page(id, await world.user("admin", "admin"));
      expect([seen.items.length, seen.candidates]).toEqual([1, []]);
    });

    it("stops at twenty a day", async () => {
      const id = await world.mission(author);
      const crowd = await Promise.all(
        Array.from({ length: MISSION_INVITATIONS_PER_DAY }, (_, index) => world.user(`c${index}`)),
      );
      await world.db
        .insert(missionInvitations)
        .values(crowd.map((who) => ({ missionId: id, userId: who.id, invitedAt: daysAgo(0.9) })));
      await tookPart(alice);
      await world.refused(inviting(id, alice), 429, "rate_limited");
      await world.db
        .update(missionInvitations)
        .set({ invitedAt: daysAgo(1.1) })
        .where(eq(missionInvitations.userId, crowd[0]!.id));
      await invite(id, alice);
    });
  });

  describe("accepting", () => {
    it("makes them a participant at once, and tells the author", async () => {
      await tookPart(alice);
      const id = await world.mission(author, { title: "Booking form", places: 1 });
      await invite(id, alice);
      const [invited] = await told("invited", 1);
      expect(invited).toEqual({
        to: alice.id,
        payload: {
          type: "mission",
          missionId: id,
          missionTitle: "Booking form",
          event: "invited",
          actorName: `author ${world.run}`,
          url: `/missions/${id}`,
        },
      });
      expect([(await badges(alice)).missionInvitations, await waiting(alice)]).toEqual([1, [id]]);
      expect((await world.read(alice, id)).viewerInvitation).toEqual({ canJoin: true });
      expect(await candidates(id)).toEqual([]);

      await world.ok(answering(alice, id, "accepted"));
      expect((await told("joined", 1))[0]).toMatchObject({
        to: author.id,
        payload: { actorName: `alice ${world.run}`, url: "/dashboard/missions" },
      });
      const mission = await world.read(alice, id);
      expect(mission.viewerInvitation).toBeUndefined();
      expect(mission).toMatchObject({
        acceptedCount: 1,
        viewerApplication: { status: "accepted" },
      });
      // Their own choice is no news to them.
      expect(await badges(alice)).toMatchObject({ missionInvitations: 0, missionAnswers: 0 });
      const board = await world.ok<MyMissionsResponse>(world.call(author, "GET", "/me/missions"));
      const [row] = board.items.find((one) => one.mission.id === id)!.applications;
      expect(row).toMatchObject({ status: "accepted", message: "", joinedByInvitation: true });
      expect((await page(id)).items).toMatchObject([{ status: "accepted" }]);
      await world.refused(answering(alice, id, "accepted"), 409, "invitation_not_pending");
      // Validated like anyone else.
      await world.ok(world.validating(author, id, row!.id));
    });

    it("works after the start and after the last day to apply", async () => {
      await tookPart(alice);
      await tookPart(bob);
      const id = await world.mission(author, {
        status: "in_progress",
        applyBy: daysAgo(5),
        places: 2,
      });
      await invite(id, alice);
      await world.ok(answering(alice, id, "accepted"));
      await invite(id, bob);
      await set(id, { status: "completed" });
      expect([await waiting(bob), (await badges(bob)).missionInvitations]).toEqual([[], 0]);
      expect((await world.read(bob, id)).viewerInvitation).toBeUndefined();
      await world.refused(answering(bob, id, "accepted"), 409, "mission_closed");
      await set(id, { status: "in_progress", endsAt: daysAgo(3) });
      await world.refused(answering(bob, id, "accepted"), 409, "mission_ended");
      await set(id, { hiddenAt: new Date() });
      await world.refused(answering(bob, id, "accepted"), 404, "mission_not_found");
    });

    it("gives the last place to one person, and waits for another one", async () => {
      await tookPart(alice);
      await tookPart(bob);
      const id = await world.mission(author, { places: 1 });
      await invite(id, alice);
      await invite(id, bob);
      const codes = (
        await Promise.all([answering(alice, id, "accepted"), answering(bob, id, "accepted")])
      ).map((res) => res.statusCode);
      expect([...codes].sort()).toEqual([204, 409]);
      const [winner, other] = codes[0] === 204 ? [alice, bob] : [bob, alice];
      expect((await world.read(author, id)).acceptedCount).toBe(1);
      // Still invited, and told that it is full.
      expect((await world.read(other!, id)).viewerInvitation).toEqual({ canJoin: false });
      expect([await waiting(other!), (await badges(other!)).missionInvitations]).toEqual([[], 0]);
      await world.ok(world.call(winner!, "DELETE", `/missions/${id}/applications/mine`));
      expect(await waiting(other!)).toEqual([id]);
      await world.ok(answering(other!, id, "accepted"));
    });

    it("waits for the author to finish accepting someone else", async () => {
      await tookPart(alice);
      const id = await world.mission(author, { places: 1 });
      const application = await world.apply(bob, id);
      await invite(id, alice);
      const late = await world.during(
        id,
        "UPDATE mission_applications SET status = 'accepted' WHERE id = $1",
        application,
        () => answering(alice, id, "accepted"),
      );
      expect([late.statusCode, JSON.parse(late.payload)]).toEqual([409, { error: "mission_full" }]);
      // Refused, not used up: the invitation still waits.
      expect((await world.read(alice, id)).viewerInvitation).toEqual({ canJoin: false });
    });

    it("takes the place of an application that was refused or withdrawn", async () => {
      await tookPart(alice);
      const id = await world.mission(author);
      const application = await world.apply(alice, id);
      await world.ok(world.deciding(author, id, application, "rejected"));
      await invite(id, alice);
      // The page offers to join instead.
      await world.refused(world.applying(alice, id), 409, "invitation_pending");
      await world.ok(answering(alice, id, "accepted"));
      const rows = await world.db
        .select()
        .from(missionApplications)
        .where(eq(missionApplications.missionId, id));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ id: application, status: "accepted", message: "" });

      // They leave, and can be invited, or apply, again.
      await world.ok(world.call(alice, "DELETE", `/missions/${id}/applications/mine`));
      expect(await candidates(id)).toEqual([alice.id]);
      await world.apply(alice, id);
      const [again] = await world.db
        .select()
        .from(missionApplications)
        .where(eq(missionApplications.missionId, id));
      expect(again).toMatchObject({ status: "pending", joinedByInvitation: false });
    });

    it("does not count in the answer time of the author", async () => {
      await tookPart(alice);
      const id = await world.mission(author);
      await invite(id, alice);
      await world.ok(answering(alice, id, "accepted"));
      await world.db
        .update(missionApplications)
        .set({ firstAnsweredAt: new Date() })
        .where(and(eq(missionApplications.missionId, id)));
      const { answers } = await world.ok<MyMissionsResponse>(
        world.call(author, "GET", "/me/missions"),
      );
      expect(answers.received).toBe(0);
    });
  });

  describe("saying no, and taking it back", () => {
    it("shows the refusal to the author, without a push, and for good", async () => {
      await tookPart(alice);
      const id = await world.mission(author);
      await invite(id, alice);
      await world.refused(inviting(id, alice), 409, "already_invited");
      await world.ok(answering(alice, id, "declined"));
      await told("joined", 0);
      expect(await page(id)).toMatchObject({ items: [{ status: "declined" }], candidates: [] });
      expect(await waiting(alice)).toEqual([]);
      await world.refused(inviting(id, alice), 409, "mission_invitation_declined");
      // For this mission only. They can still apply by themself.
      const other = await world.mission(author);
      expect(await candidates(other)).toEqual([alice.id]);
      await world.apply(alice, id);
    });

    it("lets the author cancel, then invite again", async () => {
      await tookPart(alice);
      const id = await world.mission(author);
      const cancelling = (by: User) =>
        world.call(by, "DELETE", `/missions/${id}/invitations/${alice.id}`);
      await world.refused(cancelling(author), 409, "invitation_not_pending");
      await invite(id, alice);
      await world.refused(cancelling(alice), 403, "forbidden");
      await world.ok(cancelling(author));
      expect([await waiting(alice), (await page(id)).items]).toEqual([[], []]);
      await world.refused(answering(alice, id, "accepted"), 409, "invitation_not_pending");
      expect(await candidates(id)).toEqual([alice.id]);
      await invite(id, alice);
      expect(await waiting(alice)).toEqual([id]);
    });

    it("ends with a block, whoever blocks", async () => {
      for (const [blocker, other] of [
        [author, alice],
        [bob, author],
      ] as const) {
        const invited = blocker === author ? alice : bob;
        await tookPart(invited);
        const id = await world.mission(author);
        await invite(id, invited);
        await world.ok(world.call(blocker, "POST", `/users/${other.id}/block`));
        expect(await waiting(invited)).toEqual([]);
        await world.refused(answering(invited, id, "accepted"), 409, "invitation_not_pending");
      }
    });
  });

  it("stays between the author and the invited person", async () => {
    await tookPart(alice);
    const id = await world.mission(author);
    await invite(id, alice);
    for (const who of [null, bob, author]) {
      const said = JSON.stringify(await world.read(who, id));
      expect(said).not.toContain("viewerInvitation");
      expect(said).not.toContain(alice.id);
    }
    const profile = await world.call(null, "GET", `/users/${author.id}/missions`);
    expect(profile.payload).not.toContain("nvitation");
  });

  it("is not counted twice for a member with an alert", async () => {
    await tookPart(alice);
    const skill = await world.skill("react");
    await world.ok(world.call(alice, "PUT", `/me/mission-alerts/${skill.id}`));
    const id = await world.mission(author, { skillIds: [skill.id] });
    expect(await badges(alice)).toMatchObject({ missionAlerts: 1, missionInvitations: 0 });
    await invite(id, alice);
    expect(await badges(alice)).toMatchObject({ missionAlerts: 0, missionInvitations: 1 });
  });
});
