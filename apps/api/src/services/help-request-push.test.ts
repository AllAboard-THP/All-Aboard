/** Replies to help requests (Docs/product/help-requests.md): push notifications. */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
import type {
  CreateHelpRequestResponse,
  CreateResponseResponse,
  HelpRequestPushPayload,
  UpdateUserMeResponse,
} from "@allaboard/types";
import type { AppDatabase } from "../db/client";
import { denylistPatterns, helpRequests, pushSubscriptions, responses } from "../db/schema";
import { openMissionWorld, type MissionWorld, type User } from "../test/missions-harness";
import {
  notifyReply,
  REPLY_PUSH_INTERVAL_MS,
  resetHelpRequestPushForTests,
  type ReplyPushInput,
} from "./help-request-push";
import { setPushSenderForTests, type PushResult } from "./push";

describe.skipIf(!process.env.DATABASE_URL)("help requests: push notifications (database)", () => {
  let world: MissionWorld;
  let bob: User;
  let alice: User;
  let carol: User;
  let admin: User;
  /** What each browser received, by owner. */
  let sent: { to: string; payload: HelpRequestPushPayload }[];
  let owners: Map<string, string>;
  let answer: PushResult;
  const requestIds: string[] = [];

  beforeAll(async () => {
    world = await openMissionWorld();
    await world.db
      .insert(denylistPatterns)
      .values({ label: `push ${world.run}`, pattern: `forbidden-${world.run}` });
  }, 60_000);
  beforeEach(async () => {
    sent = [];
    owners = new Map();
    answer = "sent";
    resetHelpRequestPushForTests();
    setPushSenderForTests({
      async send(target, body) {
        if (answer !== "sent") return answer;
        sent.push({
          to: owners.get(target.endpoint)!,
          payload: JSON.parse(body) as HelpRequestPushPayload,
        });
        return "sent";
      },
    });
    bob = await world.user("bob");
    alice = await world.user("alice");
    carol = await world.user("carol");
    admin = await world.user("admin", "admin");
    await subscribe(bob, "bob");
    await subscribe(alice, "alice");
  });
  afterEach(() => setPushSenderForTests(undefined));
  afterAll(async () => {
    if (!world) return;
    await world.db.delete(denylistPatterns).where(eq(denylistPatterns.label, `push ${world.run}`));
    if (requestIds.length > 0) {
      await world.db.delete(helpRequests).where(inArray(helpRequests.id, requestIds));
    }
    await world.close();
  });

  async function subscribe(user: User, name: string) {
    const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
    owners.set(endpoint, name);
    await world.db
      .insert(pushSubscriptions)
      .values({ userId: user.id, endpoint, p256dh: "BPub", auth: "secret" });
  }
  async function ask(author: User, title = `Endless useEffect ${randomUUID()}`) {
    const { item } = await world.ok<CreateHelpRequestResponse>(
      world.call(author, "POST", "/help-requests", { title, body: "It never stops." }),
    );
    requestIds.push(item.id);
    return item.id;
  }
  const reply = async (author: User, id: string, body = "Memoize the callback.") =>
    (
      await world.ok<CreateResponseResponse>(
        world.call(author, "POST", `/help-requests/${id}/responses`, {
          body,
          codeSnippet: "useCallback(load, []);",
        }),
      )
    ).item.id;
  /** Pushes leave after the reply: wait for them, then make sure no other follows. */
  async function received(expected: number) {
    await vi.waitFor(() => expect(sent).toHaveLength(expected), { timeout: 3000 });
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(sent).toHaveLength(expected);
  }

  it("tells the author who replied, and nothing of the reply", async () => {
    const title = `Endless useEffect ${world.run}`;
    const id = await ask(bob, title);
    await reply(alice, id);
    await received(1);
    expect(sent[0]).toEqual({
      to: "bob",
      payload: {
        type: "help_request",
        helpRequestId: id,
        requestTitle: title,
        event: "reply",
        actorName: `alice ${world.run}`,
        url: `/requests/${id}`,
      },
    });
    const all = JSON.stringify(sent);
    for (const secret of ["Memoize", "useCallback", "It never stops"]) {
      expect(all).not.toContain(secret);
    }
  });

  it("announces each person who replies, but not the author, nor three replies in a row", async () => {
    const id = await ask(bob);
    await reply(alice, id);
    await received(1);
    await reply(alice, id, "Or this.");
    await reply(alice, id, "Or that.");
    await reply(bob, id, "Thanks!");
    await reply(carol, id);
    await received(2);
    expect(sent.map((one) => one.payload.actorName)).toEqual([
      `alice ${world.run}`,
      `carol ${world.run}`,
    ]);
  });

  it("waits until a reply held by moderation can be read", async () => {
    const id = await ask(bob);
    const approved = await reply(alice, id, `forbidden-${world.run}`);
    const edited = await reply(carol, id, `forbidden-${world.run} too`);
    await received(0);

    await world.ok(world.call(admin, "POST", `/admin/moderation/responses/${approved}/approve`));
    await received(1);
    expect(sent[0]!.payload.actorName).toBe(`alice ${world.run}`);

    const patch = (body: string) =>
      world.ok(world.call(carol, "PATCH", `/help-requests/${id}/responses/${edited}`, { body }));
    await patch(`still forbidden-${world.run}`);
    await received(1);
    await patch("Now it is fine.");
    await received(2);
    // An edit of a reply that could already be read says nothing new.
    resetHelpRequestPushForTests();
    await patch("Now it is clearer.");
    await received(2);
  });

  it("follows the option of the profile, on at first", async () => {
    const me = async (body: Record<string, unknown>) =>
      (await world.ok<UpdateUserMeResponse>(world.call(bob, "PATCH", "/users/me", body))).item;
    expect((await me({ headline: "Student" })).notifyOnComment).toBe(true);
    expect((await me({ notifyOnComment: false })).notifyOnComment).toBe(false);
    const id = await ask(bob);
    await reply(alice, id);
    await received(0);
    await me({ notifyOnComment: true });
    await reply(carol, id);
    await received(1);
  });

  it("never makes the reply fail", async () => {
    const send = vi.fn(async () => {
      throw new Error("push service down");
    });
    setPushSenderForTests({ send });
    const id = await ask(bob);
    const replyId = await reply(alice, id);
    // Wait for the attempt, so that it does not reach the next test.
    await vi.waitFor(() => expect(send).toHaveBeenCalled(), { timeout: 3000 });
    const [row] = await world.db.select().from(responses).where(eq(responses.id, replyId));
    expect(row!.body).toBe("Memoize the callback.");
  });

  describe("decides", () => {
    let input: ReplyPushInput;
    const t0 = Date.now();
    const notify = (now = t0, more: Partial<ReplyPushInput> = {}) =>
      notifyReply(world.db as unknown as AppDatabase, { ...input, ...more }, now);
    const change = (values: Partial<typeof helpRequests.$inferInsert>) =>
      world.db.update(helpRequests).set(values).where(eq(helpRequests.id, input.helpRequestId));

    beforeEach(async () => {
      input = { helpRequestId: await ask(bob), authorId: alice.id, flaggedForModeration: false };
    });

    it("one push every 15 minutes per request and person who replies", async () => {
      expect(await notify()).toBe("sent");
      expect(await notify(t0 + REPLY_PUSH_INTERVAL_MS - 1)).toBe("throttled");
      expect(await notify(t0 + 1, { authorId: carol.id })).toBe("sent");
      expect(await notify(t0 + 1, { helpRequestId: await ask(bob) })).toBe("sent");
      expect(await notify(t0 + REPLY_PUSH_INTERVAL_MS)).toBe("sent");
      expect(sent).toHaveLength(4);
    });

    it("nothing for a request nobody can open, or a hidden reply", async () => {
      expect(await notify(t0, { flaggedForModeration: true })).toBe("hidden");
      await change({ flaggedForModeration: true });
      expect(await notify()).toBe("hidden");
      await change({ flaggedForModeration: false, deletedAt: new Date() });
      expect(await notify()).toBe("hidden");
      expect(await notify(t0, { helpRequestId: randomUUID() })).toBe("hidden");
      expect(sent).toHaveLength(0);
    });

    it("still tells about a resolved request", async () => {
      await change({ status: "resolved" });
      expect(await notify()).toBe("sent");
    });

    it("nothing for one's own reply, an old author without an account, or a block", async () => {
      expect(await notify(t0, { authorId: bob.id })).toBe("own_reply");
      await world.ok(world.call(bob, "POST", `/users/${alice.id}/block`));
      expect(await notify()).toBe("blocked");
      await world.ok(world.call(carol, "POST", `/users/${bob.id}/block`));
      expect(await notify(t0, { authorId: carol.id })).toBe("blocked");
      await change({ authorId: "bob" });
      expect(await notify()).toBe("no_account");
      await change({ authorId: randomUUID() });
      expect(await notify()).toBe("no_account");
      expect(sent).toHaveLength(0);
    });

    it("nothing without a browser or a key, and does not hold back the next one", async () => {
      await world.db.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, bob.id));
      expect(await notify()).toBe("no_subscription");
      await subscribe(bob, "bob");
      expect(await notify()).toBe("sent");
      setPushSenderForTests(null);
      expect(await notify(t0 + 2 * REPLY_PUSH_INTERVAL_MS)).toBe("off");
    });
  });
});
