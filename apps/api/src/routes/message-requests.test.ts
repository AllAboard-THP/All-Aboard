import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ChatSocketEvent,
  ConversationInboxItem,
  ConversationSearchResponse,
  MeBadgesResponse,
  MessagesListResponse,
  UserRole,
} from "@allaboard/types";

import { buildApp } from "../app";
import {
  certifications,
  conversationParticipants,
  helpRequests,
  messages,
  missionApplications,
  missions,
  projectApplications,
  projectContributors,
  projects,
  projectSpots,
  responses,
  skills,
  users,
} from "../db/schema";
import { resetChatBroadcastHub, subscribeToConversation } from "../services/chat-broadcast";
import {
  MESSAGE_REQUEST_MAX_LENGTH,
  MESSAGE_REQUESTS_PER_DAY,
  loadSharedContexts,
  recipientActedFirst,
} from "../services/message-requests";
import { setPushSenderForTests } from "../services/push";
import { ensureMigrated } from "../test/ensure-migrated.js";
import { openConversation } from "../test/open-conversation.js";

type Member = { id: string };

/** Docs/product/connections.md, slice 1. */
describe.skipIf(!process.env.DATABASE_URL)("message requests (database)", () => {
  let pool: pg.Pool;
  let db: ReturnType<typeof drizzle>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let skillId: string;
  const run = randomUUID().slice(0, 8);

  async function member(role: UserRole = "student"): Promise<Member> {
    const [row] = await db
      .insert(users)
      .values({ email: `req-${randomUUID()}@test.local`, role, fullName: `Member ${run}` })
      .returning({ id: users.id });
    return row!;
  }

  function call(
    user: Member,
    method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
    url: string,
    payload?: Record<string, unknown>,
  ) {
    return app.inject({
      method,
      url,
      headers: { authorization: `Bearer ${app.jwt.sign({ sub: user.id })}` },
      ...(payload ? { payload } : {}),
    });
  }
  const read = <T>(res: { payload: string }) => JSON.parse(res.payload) as T;

  async function open(sender: Member, recipient: Member): Promise<string> {
    const res = await call(sender, "POST", "/conversations", { recipientId: recipient.id });
    return read<{ item: { id: string } }>(res).item.id;
  }
  const send = (user: Member, conversationId: string, body = "Hello") =>
    call(user, "POST", `/conversations/${conversationId}/messages`, { body });
  const thread = async (user: Member, conversationId: string) =>
    read<MessagesListResponse>(await call(user, "GET", `/conversations/${conversationId}/messages`));
  const inbox = async (user: Member, query = "") =>
    read<{ items: ConversationInboxItem[] }>(await call(user, "GET", `/conversations${query}`)).items;
  const badges = async (user: Member) =>
    read<MeBadgesResponse>(await call(user, "GET", "/me/badges"));
  const answer = (user: Member, conversationId: string, status: string) =>
    call(user, "PATCH", `/conversations/${conversationId}/request`, { status });

  /** A stranger's message, waiting for the recipient. */
  async function request(body = "Hello") {
    const [sender, recipient] = [await member(), await member()];
    const conversationId = await open(sender, recipient);
    const res = await send(sender, conversationId, body);
    expect(res.statusCode).toBe(201);
    return {
      sender,
      recipient,
      conversationId,
      messageId: read<{ item: { id: string } }>(res).item.id,
    };
  }

  function watch(conversationId: string): ChatSocketEvent[] {
    const events: ChatSocketEvent[] = [];
    subscribeToConversation(conversationId, {
      readyState: 1,
      send: (payload: string) => events.push(JSON.parse(payload) as ChatSocketEvent),
    } as never);
    return events;
  }

  async function helpRequest(
    author: Member,
    values: Partial<typeof helpRequests.$inferInsert> = {},
  ) {
    const [row] = await db
      .insert(helpRequests)
      .values({ title: "N+1 queries in Rails", authorId: author.id, ...values })
      .returning({ id: helpRequests.id });
    return row!.id;
  }
  async function reply(author: Member, helpRequestId: string, flagged = false) {
    await db
      .insert(responses)
      .values({ helpRequestId, authorId: author.id, body: "Use includes", flaggedForModeration: flagged });
  }
  async function mission(author: Member, values: Partial<typeof missions.$inferInsert> = {}) {
    const [row] = await db
      .insert(missions)
      .values({
        authorId: author.id,
        kind: "hackathon",
        title: "Open data hackathon",
        description: "48 hours",
        ...values,
      })
      .returning({ id: missions.id });
    return row!.id;
  }
  async function applyTo(
    missionId: string,
    applicant: Member,
    status: "pending" | "accepted" | "rejected" | "withdrawn",
  ) {
    await db
      .insert(missionApplications)
      .values({ missionId, applicantId: applicant.id, message: "I am in", status });
  }
  async function project(owner: Member, title = "Bike map") {
    const [row] = await db
      .insert(projects)
      .values({ ownerId: owner.id, title, summary: "A map" })
      .returning({ id: projects.id });
    return row!.id;
  }
  async function contributor(
    projectId: string,
    user: Member,
    status: "pending" | "accepted" | "declined" | "left",
    invitedAt = new Date(),
  ) {
    await db.insert(projectContributors).values({ projectId, userId: user.id, status, invitedAt });
  }
  async function spotApplication(
    owner: Member,
    applicant: Member,
    status: "pending" | "declined" | "withdrawn",
  ) {
    const [spot] = await db
      .insert(projectSpots)
      .values({ projectId: await project(owner), title: "Designer", description: "Draw the map" })
      .returning({ id: projectSpots.id });
    await db
      .insert(projectApplications)
      .values({ spotId: spot!.id, applicantId: applicant.id, message: "Me", status });
  }
  async function plusOne(from: Member, to: Member, revokedAt: Date | null = null) {
    await db
      .insert(certifications)
      .values({ recipientId: to.id, attesterId: from.id, skillId, revokedAt });
  }

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    db = drizzle(pool);
    await ensureMigrated(process.env.DATABASE_URL!);
    app = await buildApp({ pool, evaluateModeration: async () => true });
    const [skill] = await db
      .insert(skills)
      .values({ slug: `req-${run}`, label: `Requests ${run}` })
      .returning({ id: skills.id });
    skillId = skill!.id;
  });

  beforeEach(() => resetChatBroadcastHub());

  afterAll(async () => {
    resetChatBroadcastHub();
    await app.close();
    await pool.end();
  });

  describe("the recipient acted first", () => {
    type Case = [string, (sender: Member, recipient: Member) => Promise<void>];

    const opens: Case[] = [
      ["answered the sender's question", async (s, r) => reply(r, await helpRequest(s))],
      ["gave the sender a +1", async (s, r) => plusOne(r, s)],
      ["applied to the sender's mission", async (s, r) => applyTo(await mission(s), r, "pending")],
      ["was not selected on the sender's mission", async (s, r) => applyTo(await mission(s), r, "rejected")],
      ["accepted the sender on their mission", async (s, r) => applyTo(await mission(r), s, "accepted")],
      ["contributes to the sender's project", async (s, r) => contributor(await project(s), r, "accepted")],
      ["has the sender on their project", async (s, r) => contributor(await project(r), s, "accepted")],
      [
        "is on the same third-party team",
        async (s, r) => {
          const id = await project(await member());
          await contributor(id, s, "accepted");
          await contributor(id, r, "accepted");
        },
      ],
      ["applied to a spot on the sender's project", async (s, r) => spotApplication(s, r, "pending")],
      ["invited the sender to their project", async (s, r) => contributor(await project(r), s, "pending")],
    ];

    it.each(opens)("opens the inbox: the recipient %s", async (_name, act) => {
      const [sender, recipient] = [await member(), await member()];
      await act(sender, recipient);
      const conversationId = await open(sender, recipient);
      await send(sender, conversationId, "one");
      expect((await send(sender, conversationId, "two")).statusCode).toBe(201);
      expect(await inbox(recipient)).toMatchObject([
        { id: conversationId, requestState: "accepted", unreadCount: 2 },
      ]);
    });

    const stays: Case[] = [
      ["the sender answered their question", async (s, r) => reply(s, await helpRequest(r))],
      ["the sender gave them a +1", async (s, r) => plusOne(s, r)],
      ["the sender applied to their mission", async (s, r) => applyTo(await mission(r), s, "pending")],
      ["the sender applied to their spot", async (s, r) => spotApplication(r, s, "pending")],
      ["the sender invited them", async (s, r) => contributor(await project(s), r, "pending")],
      ["they withdrew their application", async (s, r) => applyTo(await mission(s), r, "withdrawn")],
      ["they withdrew from the spot", async (s, r) => spotApplication(s, r, "withdrawn")],
      ["they withdrew their +1", async (s, r) => plusOne(r, s, new Date())],
      ["they left the team", async (s, r) => contributor(await project(s), r, "left")],
      [
        "their invitation expired",
        async (s, r) =>
          contributor(await project(r), s, "pending", new Date(Date.now() - 31 * 86_400_000)),
      ],
      ["their answer is under moderation", async (s, r) => reply(r, await helpRequest(s), true)],
      [
        "the question they answered was deleted",
        async (s, r) => reply(r, await helpRequest(s, { deletedAt: new Date() })),
      ],
      [
        "they asked for a mentor, and the sender is not one",
        async (_s, r) => void (await helpRequest(r, { mentorHelpRequested: true })),
      ],
    ];

    it.each(stays)("stays a request: %s", async (_name, act) => {
      const [sender, recipient] = [await member(), await member()];
      await act(sender, recipient);
      const conversationId = await open(sender, recipient);
      await send(sender, conversationId);
      expect(await inbox(recipient)).toMatchObject([{ id: conversationId, requestState: "pending" }]);
    });

    it("lets admins write to anyone, and mentors to members who ask for one", async () => {
      const [admin, mentor, recipient] = [await member("admin"), await member("mentor"), await member()];
      const acted = (sender: Member) =>
        recipientActedFirst(db as never, { senderId: sender.id, recipientId: recipient.id });
      expect(await acted(admin)).toBe(true);
      expect(await acted(mentor)).toBe(false);
      const id = await helpRequest(recipient, { mentorHelpRequested: true });
      expect(await acted(mentor)).toBe(true);
      await db.update(helpRequests).set({ status: "resolved" }).where(eq(helpRequests.id, id));
      expect(await acted(mentor)).toBe(false);
    });
  });

  describe("for the recipient", () => {
    it("waits outside the unread count, and opens when they accept", async () => {
      const { sender, recipient, conversationId } = await request();
      expect(await badges(recipient)).toMatchObject({ unreadMessages: 0, messageRequests: 1 });

      const events = watch(conversationId);
      const accepted = await answer(recipient, conversationId, "accepted");
      expect(accepted.statusCode).toBe(200);
      expect(read(accepted)).toEqual({ requestState: "accepted" });
      expect(events).toEqual([{ type: "conversation.request_accepted", conversationId }]);
      expect(await badges(recipient)).toMatchObject({ unreadMessages: 1, messageRequests: 0 });
      expect((await send(sender, conversationId, "Thanks")).statusCode).toBe(201);
      expect((await answer(recipient, conversationId, "accepted")).statusCode).toBe(409);
    });

    it("accepts by replying", async () => {
      const { sender, recipient, conversationId } = await request();
      expect((await thread(recipient, conversationId)).canSend).toBe(true);
      expect((await send(recipient, conversationId, "Hi")).statusCode).toBe(201);
      expect((await inbox(recipient))[0]).toMatchObject({ requestState: "accepted" });
      expect((await thread(sender, conversationId)).canSend).toBe(true);
    });

    it("sets it aside, and can still accept it later", async () => {
      const { sender, recipient, conversationId } = await request();
      expect((await answer(recipient, conversationId, "ignored")).statusCode).toBe(200);
      expect(await inbox(recipient)).toEqual([]);
      expect(await badges(recipient)).toMatchObject({ unreadMessages: 0, messageRequests: 0 });
      expect(await inbox(recipient, "?requests=ignored")).toMatchObject([
        { id: conversationId, requestState: "ignored" },
      ]);
      expect((await answer(recipient, conversationId, "ignored")).statusCode).toBe(409);
      expect((await answer(recipient, conversationId, "accepted")).statusCode).toBe(200);
      expect((await send(sender, conversationId)).statusCode).toBe(201);
    });

    it("sees nothing until a message is there, and nothing once it is deleted", async () => {
      const [sender, recipient] = [await member(), await member()];
      const conversationId = await open(sender, recipient);
      expect(await inbox(recipient)).toEqual([]);
      expect(await inbox(sender)).toMatchObject([{ id: conversationId, requestState: "accepted" }]);
      // The recipient opens the same empty conversation: nothing to accept.
      expect(await thread(recipient, conversationId)).toMatchObject({ requestState: "accepted", canSend: true });

      const { item } = read<{ item: { id: string } }>(await send(sender, conversationId));
      expect(await inbox(recipient)).toHaveLength(1);
      await call(sender, "DELETE", `/conversations/${conversationId}/messages/${item.id}`);
      expect(await inbox(recipient)).toEqual([]);
      expect(await badges(recipient)).toMatchObject({ messageRequests: 0 });
    });

    it("finds it in search only once accepted", async () => {
      const word = `parapluie${run}`;
      const { sender, recipient, conversationId } = await request(`Un ${word}`);
      const hits = async (user: Member) =>
        read<ConversationSearchResponse>(await call(user, "GET", `/conversations/search?q=${word}`)).items;
      expect(await hits(sender)).toHaveLength(1);
      expect(await hits(recipient)).toEqual([]);
      await answer(recipient, conversationId, "accepted");
      expect(await hits(recipient)).toHaveLength(1);
    });

    it("opens by itself once they deal with the sender, but not after ignoring", async () => {
      const waiting = await request();
      const ignored = await request();
      await answer(ignored.recipient, ignored.conversationId, "ignored");
      for (const { sender, recipient } of [waiting, ignored]) {
        await reply(recipient, await helpRequest(sender));
      }
      expect((await thread(waiting.sender, waiting.conversationId)).canSend).toBe(true);
      expect(await inbox(waiting.recipient)).toMatchObject([{ requestState: "accepted" }]);
      expect((await thread(ignored.sender, ignored.conversationId)).canSend).toBe(false);
      expect(await inbox(ignored.recipient)).toEqual([]);
    });

    it("only answers a request they received", async () => {
      const { sender, conversationId } = await request();
      const outsider = await member();
      expect((await answer(sender, conversationId, "accepted")).statusCode).toBe(409);
      expect((await answer(outsider, conversationId, "accepted")).statusCode).toBe(403);
      expect((await answer(sender, "nope", "accepted")).statusCode).toBe(404);
      expect((await answer(sender, conversationId, "pending")).statusCode).toBe(400);
    });

    it("moves the request aside when they block, and unblocking does not bring it back", async () => {
      const { sender, recipient, conversationId } = await request();
      await call(recipient, "POST", `/users/${sender.id}/block`);
      expect(await inbox(recipient)).toEqual([]);
      expect((await answer(recipient, conversationId, "accepted")).statusCode).toBe(403);
      await call(recipient, "DELETE", `/users/${sender.id}/block`);
      expect(await inbox(recipient)).toEqual([]);
      expect(await inbox(recipient, "?requests=ignored")).toHaveLength(1);
    });
  });

  describe("for the sender", () => {
    it("allows one text message until there is an answer", async () => {
      const [sender, recipient] = [await member(), await member()];
      const conversationId = await open(sender, recipient);
      const base = `/conversations/${conversationId}/messages`;
      expect(await thread(sender, conversationId)).toMatchObject({ canSend: true, nextMessageIsRequest: true });

      const long = await send(sender, conversationId, "x".repeat(MESSAGE_REQUEST_MAX_LENGTH + 1));
      expect([long.statusCode, read(long)]).toEqual([400, { error: "request_too_long" }]);
      const media = await app.inject({
        method: "POST",
        url: base,
        headers: {
          authorization: `Bearer ${app.jwt.sign({ sub: sender.id })}`,
          "content-type": "multipart/form-data; boundary=x",
        },
        payload: "--x--\r\n",
      });
      expect([media.statusCode, read(media)]).toEqual([400, { error: "request_text_only" }]);

      const sent = await send(sender, conversationId, "x".repeat(MESSAGE_REQUEST_MAX_LENGTH));
      expect(sent.statusCode).toBe(201);
      const { item } = read<{ item: { id: string } }>(sent);
      const again = await send(sender, conversationId);
      expect([again.statusCode, read(again)]).toEqual([403, { error: "request_pending" }]);
      const waiting = await thread(sender, conversationId);
      expect(waiting).toMatchObject({ canSend: false, sendBlocker: "request_pending" });
      expect(waiting).not.toHaveProperty("nextMessageIsRequest");

      expect((await call(sender, "PATCH", `${base}/${item.id}`, { body: "other" })).statusCode).toBe(403);
      const heart = encodeURIComponent("👍");
      expect((await call(recipient, "PUT", `${base}/${item.id}/reactions/${heart}`)).statusCode).toBe(403);

      // They can take it back and write another one.
      expect((await call(sender, "DELETE", `${base}/${item.id}`)).statusCode).toBe(200);
      expect((await send(sender, conversationId, "Better")).statusCode).toBe(201);
    });

    it("keeps one of two messages sent at once", async () => {
      const [sender, recipient] = [await member(), await member()];
      const conversationId = await open(sender, recipient);
      const codes = await Promise.all(["a", "b", "c"].map((body) => send(sender, conversationId, body)));
      expect(codes.map((res) => res.statusCode).sort()).toEqual([201, 403, 403]);
      const rows = await db.select().from(messages).where(eq(messages.conversationId, conversationId));
      expect(rows).toHaveLength(1);
    });

    it(`starts ${MESSAGE_REQUESTS_PER_DAY} requests a day, ordinary conversations aside`, async () => {
      const sender = await member();
      const ids: string[] = [];
      for (let i = 0; i < MESSAGE_REQUESTS_PER_DAY; i += 1) {
        ids.push(await open(sender, await member()));
      }
      const codes = await Promise.all(ids.map((id) => send(sender, id)));
      expect(codes.every((res) => res.statusCode === 201)).toBe(true);

      const eleventh = await open(sender, await member());
      const refused = await send(sender, eleventh);
      expect([refused.statusCode, read(refused)]).toEqual([429, { error: "rate_limited" }]);

      // Not a request: the recipient answered the sender.
      const helper = await member();
      await reply(helper, await helpRequest(sender));
      expect((await send(sender, await open(sender, helper))).statusCode).toBe(201);

      await db
        .update(conversationParticipants)
        .set({ requestedAt: new Date(Date.now() - 25 * 3_600_000) })
        .where(eq(conversationParticipants.conversationId, ids[0]!));
      expect((await send(sender, eleventh)).statusCode).toBe(201);
    });

    it("reads the same thing whether the request is unopened, read or ignored", async () => {
      const { sender, recipient, conversationId } = await request();
      const seen = async () => ({
        inbox: await inbox(sender),
        thread: await thread(sender, conversationId),
        retry: read(await send(sender, conversationId)),
      });
      const unopened = await seen();
      const events = watch(conversationId);

      await thread(recipient, conversationId);
      await call(recipient, "PATCH", `/conversations/${conversationId}/read`);
      expect(await seen()).toEqual(unopened);

      await answer(recipient, conversationId, "ignored");
      expect(await seen()).toEqual(unopened);
      await call(recipient, "POST", `/conversations/${conversationId}/reports`, { reason: "spam" });
      expect(await seen()).toEqual(unopened);

      expect(events).toEqual([]);
      expect(unopened.thread).not.toHaveProperty("peerLastReadAt");
    });

    it("does not relay the recipient's typing before they accept", async () => {
      const { sender, recipient, conversationId } = await request();
      const connect = async (user: Member) =>
        app.injectWS(`/conversations/${conversationId}/ws?token=${app.jwt.sign({ sub: user.id })}`);
      const senderWs = await connect(sender);
      const recipientWs = await connect(recipient);
      const received: ChatSocketEvent[] = [];
      senderWs.on("message", (data) => received.push(JSON.parse(String(data)) as ChatSocketEvent));
      // Subscriptions are set up after async checks.
      await new Promise((resolve) => setTimeout(resolve, 300));
      recipientWs.send(JSON.stringify({ type: "typing" }));
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(received).toEqual([]);
      senderWs.terminate();
      recipientWs.terminate();
    });
  });

  describe("push", () => {
    const saved = { ...process.env };
    let sent: number;

    beforeEach(() => {
      process.env.VAPID_PUBLIC_KEY = "BTestPublicKey";
      process.env.VAPID_PRIVATE_KEY = "test-private-key";
      process.env.VAPID_SUBJECT = "mailto:test@example.org";
      sent = 0;
      setPushSenderForTests({
        send: async () => {
          sent += 1;
          return "sent";
        },
      });
    });
    afterEach(() => {
      setPushSenderForTests(undefined);
      for (const key of ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"]) {
        if (saved[key] === undefined) delete process.env[key];
        else process.env[key] = saved[key];
      }
    });
    const subscribe = (user: Member) =>
      call(user, "POST", "/me/push-subscriptions", {
        endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
        keys: { p256dh: "BPub", auth: "secret" },
      });
    const quiet = () => new Promise((resolve) => setTimeout(resolve, 300));

    it("stays silent for a request, and speaks once it is accepted", async () => {
      const [sender, recipient] = [await member(), await member()];
      await subscribe(recipient);
      const conversationId = await open(sender, recipient);
      await send(sender, conversationId);
      await quiet();
      expect(sent).toBe(0);
      await answer(recipient, conversationId, "accepted");
      await send(sender, conversationId, "Thanks");
      await vi.waitFor(() => expect(sent).toBe(1));
    });

    it("respects the private messages option", async () => {
      const [sender, recipient] = [await member(), await member()];
      await subscribe(recipient);
      await call(recipient, "PATCH", "/users/me", { notifyOnMessage: false });
      const conversationId = await open(sender, recipient);
      await openConversation(db, conversationId);
      await send(sender, conversationId);
      await quiet();
      expect(sent).toBe(0);
    });
  });

  describe("shared context", () => {
    it("says why a request arrives, to its recipient", async () => {
      const [sender, recipient] = [await member(), await member()];
      const questionId = await helpRequest(recipient);
      await reply(sender, questionId);
      const conversationId = await open(sender, recipient);
      await send(sender, conversationId);
      const context = { kind: "help", id: questionId, title: "N+1 queries in Rails", answeredBy: "them" };
      expect((await inbox(recipient))[0]).toMatchObject({ context });
      expect(await thread(recipient, conversationId)).toMatchObject({ context });
      expect((await inbox(sender))[0]).not.toHaveProperty("context");
    });

    it("prefers a project, then a mission, then an answer, and drops what is gone", async () => {
      const [me, them, stranger] = [await member(), await member(), await member()];
      const context = async () =>
        (await loadSharedContexts(db as never, me.id, [them.id, stranger.id])).get(them.id);
      const questionId = await helpRequest(them);
      await reply(me, questionId);
      expect(await context()).toMatchObject({ kind: "help", answeredBy: "me" });

      const missionId = await mission(them);
      await applyTo(missionId, me, "pending");
      expect((await context())?.kind).toBe("help");
      await db
        .update(missionApplications)
        .set({ status: "accepted" })
        .where(eq(missionApplications.missionId, missionId));
      expect(await context()).toEqual({ kind: "mission", id: missionId, title: "Open data hackathon" });

      const projectId = await project(me);
      await contributor(projectId, them, "accepted");
      expect(await context()).toEqual({ kind: "project", id: projectId, title: "Bike map" });

      await db
        .update(projectContributors)
        .set({ status: "left" })
        .where(and(eq(projectContributors.projectId, projectId), eq(projectContributors.userId, them.id)));
      await db.update(missions).set({ hiddenAt: new Date() }).where(eq(missions.id, missionId));
      expect((await context())?.kind).toBe("help");
      await db.update(helpRequests).set({ deletedAt: new Date() }).where(eq(helpRequests.id, questionId));
      expect(await context()).toBeUndefined();
      expect(await loadSharedContexts(db as never, me.id, [stranger.id])).toEqual(new Map());
    });
  });
});
