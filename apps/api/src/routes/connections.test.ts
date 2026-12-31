import { randomUUID } from "node:crypto";

import { eq, inArray, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type {
  AdminChatReportsResponse,
  ChatSocketEvent,
  ContactPolicy,
  AuthMeResponse,
  ConnectionsVisibility,
  ConversationInboxItem,
  MeBadgesResponse,
  MessagesListResponse,
  MyConnectionsResponse,
  MyConnectionsState,
  PublicUserResponse,
  UserConnectionResponse,
  UserConnectionsResponse,
  UserRole,
} from "@allaboard/types";

import { buildApp } from "../app";
import {
  helpRequests,
  memberConnections,
  outboxEvents,
  projectContributors,
  projects,
  responses,
  users,
} from "../db/schema";
import {
  CONNECTION_REQUESTS_PER_DAY,
  CONNECTIONS_PAGE_SIZE,
  eraseExpiredNotes,
} from "../lib/connections";
import { directKeyFor } from "../lib/direct-key";
import {
  resetChatBroadcastHub,
  subscribeToConversation,
  subscribeToInbox,
} from "../services/chat-broadcast";
import { ensureMigrated } from "../test/ensure-migrated.js";

type Member = { id: string; role?: UserRole };

const NOTE = "On s’est croisés au hackathon de Lyon.";
const DAY_MS = 86_400_000;

/** Docs/product/connections.md, slice 3. */
describe.skipIf(!process.env.DATABASE_URL)("connections between members (database)", () => {
  let pool: pg.Pool;
  let db: ReturnType<typeof drizzle>;
  let app: Awaited<ReturnType<typeof buildApp>>;

  type Values = {
    contactPolicy?: ContactPolicy;
    connectionsVisibility?: ConnectionsVisibility;
    role?: UserRole;
  };
  async function member(values: Values = {}) {
    const [row] = await db
      .insert(users)
      .values({ email: `crew-${randomUUID()}@test.local`, role: "student", fullName: "Member", ...values })
      .returning({ id: users.id, role: users.role });
    return row!;
  }
  const pair = async () => [await member(), await member()] as const;

  function call(
    user: Member,
    method: "GET" | "POST" | "PATCH" | "DELETE",
    url: string,
    payload?: Record<string, unknown>,
  ) {
    return app.inject({
      method,
      url,
      headers: {
        authorization: `Bearer ${app.jwt.sign({ sub: user.id, role: user.role ?? "student" })}`,
      },
      ...(payload ? { payload } : {}),
    });
  }
  const read = <T>(res: { payload: string }) => JSON.parse(res.payload) as T;
  /** Status and error code, e.g. `403 blocked`. */
  const outcome = (res: { statusCode: number; payload: string }) => {
    const error = res.payload ? read<{ error?: string }>(res).error : undefined;
    return error ? `${res.statusCode} ${error}` : `${res.statusCode}`;
  };

  const ask = (from: Member, to: Member, note: string | undefined = NOTE) =>
    call(from, "POST", `/users/${to.id}/connection`, note === undefined ? {} : { note });
  const askWithoutNote = (from: Member, to: Member) =>
    call(from, "POST", `/users/${to.id}/connection`, {});
  const answer = (viewer: Member, other: Member, status: string) =>
    call(viewer, "PATCH", `/users/${other.id}/connection`, { status });
  const end = (viewer: Member, other: Member) =>
    call(viewer, "DELETE", `/users/${other.id}/connection`);
  const connection = async (viewer: Member, other: Member) =>
    read<UserConnectionResponse>(await call(viewer, "GET", `/users/${other.id}/connection`));
  const list = async <S extends MyConnectionsState>(viewer: Member, state: S, page = 1) =>
    read<MyConnectionsResponse<S>>(
      await call(viewer, "GET", `/me/connections?state=${state}&page=${page}`),
    );
  const badges = async (user: Member) =>
    read<MeBadgesResponse>(await call(user, "GET", "/me/badges"));
  const inbox = async (user: Member, query = "") =>
    read<{ items: ConversationInboxItem[] }>(await call(user, "GET", `/conversations${query}`)).items;
  const thread = async (user: Member, conversationId: string) =>
    read<MessagesListResponse>(await call(user, "GET", `/conversations/${conversationId}/messages`));

  const rowOf = async (a: Member, b: Member) => {
    const [row] = await db
      .select()
      .from(memberConnections)
      .where(eq(memberConnections.pairKey, directKeyFor(a.id, b.id)));
    return row;
  };
  /** Makes the request between the two older. */
  async function age(a: Member, b: Member, days: number) {
    await db
      .update(memberConnections)
      .set({ requestedAt: new Date(Date.now() - days * DAY_MS) })
      .where(eq(memberConnections.pairKey, directKeyFor(a.id, b.id)));
  }
  async function connected() {
    const [alice, bob] = await pair();
    await ask(bob, alice);
    expect(outcome(await answer(alice, bob, "accepted"))).toBe("200");
    return [alice, bob] as const;
  }
  /** `helper` answers a question of `author`: something in common. */
  async function answerQuestion(helper: Member, author: Member) {
    const [question] = await db
      .insert(helpRequests)
      .values({ title: "N+1 queries in Rails", authorId: author.id })
      .returning({ id: helpRequests.id });
    await db
      .insert(responses)
      .values({ helpRequestId: question!.id, authorId: helper.id, body: "Use includes" });
  }
  /** A stranger's message: a request in the inbox of `to`. */
  async function write(from: Member, to: Member, body = "Hello") {
    const opened = await call(from, "POST", "/conversations", { recipientId: to.id });
    const { id } = read<{ item: { id: string } }>(opened).item;
    await call(from, "POST", `/conversations/${id}/messages`, { body });
    return id;
  }

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    db = drizzle(pool);
    await ensureMigrated(process.env.DATABASE_URL!);
    app = await buildApp({ pool, evaluateModeration: async () => true });
  });
  beforeEach(() => resetChatBroadcastHub());
  afterAll(async () => {
    resetChatBroadcastHub();
    await app.close();
    await pool.end();
  });

  describe("asking", () => {
    it("needs a note from someone with nothing in common, and shows it to the recipient", async () => {
      const [alice, bob] = await pair();
      expect(await connection(bob, alice)).toEqual({
        state: "none",
        canRequest: true,
        noteRequired: true,
      });
      expect(outcome(await askWithoutNote(bob, alice))).toBe("400 note_required");
      expect(outcome(await ask(bob, alice, "Salut !"))).toBe("400 note_required");
      expect(outcome(await ask(bob, alice, "x".repeat(201)))).toBe("400 invalid_body");

      const sent = await ask(bob, alice);
      expect(sent.statusCode).toBe(201);
      expect(read(sent)).toMatchObject({ state: "outgoing", canRequest: false });
      expect(await connection(alice, bob)).toMatchObject({ state: "incoming", note: NOTE });
      expect((await list(alice, "incoming")).items).toMatchObject([
        { member: { id: bob.id, displayName: "Member" }, note: NOTE },
      ]);
      expect(await badges(alice)).toMatchObject({ connectionRequests: 1, connectionAnswers: 0 });
      expect(outcome(await ask(bob, alice))).toBe("409 already_requested");
      // Only the recipient answers.
      expect(outcome(await answer(bob, alice, "accepted"))).toBe("409 request_not_pending");
    });

    it("does not need a note from someone who helped them, and says why they ask", async () => {
      const [alice, bob] = await pair();
      await answerQuestion(alice, bob);
      expect(await connection(bob, alice)).toMatchObject({
        noteRequired: false,
        context: { kind: "help", answeredBy: "them" },
      });
      expect((await askWithoutNote(bob, alice)).statusCode).toBe(201);
      const [item] = (await list(alice, "incoming")).items;
      expect(item).toMatchObject({ context: { kind: "help", answeredBy: "me" } });
      expect(item).not.toHaveProperty("note");
    });

    it("refuses a note with banned words, and keeps nothing", async () => {
      const [alice, bob] = await pair();
      expect(outcome(await ask(bob, alice, "Réponds-moi, espèce de connard."))).toBe(
        "422 content_rejected",
      );
      expect(await rowOf(alice, bob)).toBeUndefined();
    });

    it("respects who can contact the member first", async () => {
      const [stranger, helped] = await pair();
      const quiet = await member({ contactPolicy: "nobody" });
      expect(await connection(stranger, quiet)).toMatchObject({
        canRequest: false,
        requestBlocker: "contact_not_allowed",
      });
      expect(outcome(await ask(stranger, quiet))).toBe("403 contact_not_allowed");
      // They answered this one's question.
      await answerQuestion(quiet, helped);
      expect((await askWithoutNote(helped, quiet)).statusCode).toBe(201);
      // They can ask, and that person can answer.
      expect((await ask(quiet, stranger)).statusCode).toBe(201);
      expect((await ask(stranger, quiet)).statusCode).toBe(200);
    });

    it("stops at 20 requests a day", async () => {
      const [bob, last] = await pair();
      await db.insert(memberConnections).values(
        await Promise.all(
          Array.from({ length: CONNECTION_REQUESTS_PER_DAY }, async () => {
            const other = await member();
            return {
              pairKey: directKeyFor(bob.id, other.id),
              requesterId: bob.id,
              recipientId: other.id,
              // Taking one back does not give another.
              status: "cancelled" as const,
            };
          }),
        ),
      );
      expect(outcome(await ask(bob, last))).toBe("429 rate_limited");
      expect(await rowOf(bob, last)).toBeUndefined();
    });

    it("refuses oneself, unknown members and visitors", async () => {
      const bob = await member();
      expect(outcome(await ask(bob, bob))).toBe("400 self_connection");
      expect(outcome(await ask(bob, { id: randomUUID() }))).toBe("404 user_not_found");
      expect(outcome(await ask(bob, { id: "alice" }))).toBe("404 user_not_found");
      expect(outcome(await call(bob, "GET", "/me/connections?state=all"))).toBe("400 invalid_state");
      const visitor = await app.inject({ method: "GET", url: "/me/connections" });
      expect(visitor.statusCode).toBe(401);
    });
  });

  describe("crossed requests", () => {
    it("connect at once, even when the first one was ignored", async () => {
      const [alice, bob] = await pair();
      await ask(alice, bob);
      await answer(bob, alice, "ignored");
      const crossed = await askWithoutNote(bob, alice);
      expect(crossed.statusCode).toBe(200);
      expect(read(crossed)).toMatchObject({ state: "connected" });
      expect(await connection(alice, bob)).toMatchObject({ state: "connected" });
    });

    it("keep both notes, in the order they were written", async () => {
      const [alice, bob] = await pair();
      await ask(alice, bob, "Alice, du groupe Rails du mardi.");
      await ask(bob, alice, "Bob, je me souviens très bien !");
      const [conversation] = await inbox(alice);
      const { items } = await thread(alice, conversation!.id);
      expect(items.map((message) => [message.userId, message.body])).toEqual([
        [alice.id, "Alice, du groupe Rails du mardi."],
        [bob.id, "Bob, je me souviens très bien !"],
      ]);
    });

    it("sent at the same time make one row, and one connection", async () => {
      for (let i = 0; i < 5; i += 1) {
        const [alice, bob] = await pair();
        const codes = (await Promise.all([ask(alice, bob), ask(bob, alice)])).map(
          (res) => res.statusCode,
        );
        expect(codes.sort()).toEqual([200, 201]);
        const rows = await db
          .select()
          .from(memberConnections)
          .where(or(eq(memberConnections.requesterId, alice.id), eq(memberConnections.requesterId, bob.id)));
        expect(rows.map((row) => row.status)).toEqual(["accepted"]);
      }
    });
  });

  describe("accepting", () => {
    it("connects both, turns the note into a message, and tells the requester once", async () => {
      const [alice, bob] = await pair();
      await ask(bob, alice);
      const events: Record<string, number> = { alice: 0, bob: 0 };
      for (const [name, user] of [["alice", alice], ["bob", bob]] as const) {
        subscribeToInbox(user.id, { readyState: 1, send: () => (events[name]! += 1) } as never);
      }
      expect(read(await answer(alice, bob, "accepted"))).toMatchObject({ state: "connected" });
      expect(events).toEqual({ alice: 1, bob: 1 });

      const [item] = await inbox(alice);
      expect(item).toMatchObject({ requestState: "accepted", unreadCount: 0, canSend: true });
      expect((await thread(bob, item!.id)).items).toMatchObject([{ userId: bob.id, body: NOTE }]);
      expect((await rowOf(alice, bob))?.note).toBeNull();

      expect(await badges(bob)).toMatchObject({ connectionAnswers: 1, unreadMessages: 0 });
      expect(await badges(alice)).toMatchObject({ connectionRequests: 0, connectionAnswers: 0 });
      expect((await list(bob, "accepted")).items).toMatchObject([
        { member: { id: alice.id }, unseen: true },
      ]);
      expect((await list(alice, "accepted")).items[0]).not.toHaveProperty("unseen");
      expect((await call(bob, "POST", "/me/connections/seen")).statusCode).toBe(204);
      expect(await badges(bob)).toMatchObject({ connectionAnswers: 0 });
      expect((await list(bob, "accepted")).items[0]).not.toHaveProperty("unseen");
    });

    it("opens the message request between them, even an ignored one", async () => {
      const [alice, bob] = await pair();
      const conversationId = await write(bob, alice, "Une question");
      await call(alice, "PATCH", `/conversations/${conversationId}/request`, { status: "ignored" });
      await answerQuestion(bob, alice);
      await askWithoutNote(bob, alice);
      const events: ChatSocketEvent[] = [];
      subscribeToConversation(conversationId, {
        readyState: 1,
        send: (payload: string) => events.push(JSON.parse(payload) as ChatSocketEvent),
      } as never);

      await answer(alice, bob, "accepted");
      expect(events).toEqual([{ type: "conversation.request_accepted", conversationId }]);
      expect(await inbox(alice, "?requests=ignored")).toEqual([]);
      // Alice has not read that message: it stays unread.
      expect(await inbox(alice)).toMatchObject([{ id: conversationId, unreadCount: 1 }]);
      expect((await thread(bob, conversationId)).canSend).toBe(true);
    });

    it("leaves other messages unread when the note arrives after them", async () => {
      const [alice, bob] = await pair();
      const conversationId = await write(bob, alice, "Une question");
      await ask(bob, alice);
      await answer(alice, bob, "accepted");
      expect(await inbox(alice)).toMatchObject([{ id: conversationId, unreadCount: 2 }]);
    });

    it("opens the inbox to both, without a conversation when there is nothing to say", async () => {
      const [alice, bob] = await pair();
      await answerQuestion(bob, alice);
      await askWithoutNote(bob, alice);
      await answer(alice, bob, "accepted");
      expect(await inbox(alice)).toEqual([]);
      const conversationId = await write(bob, alice, "one");
      const second = await call(bob, "POST", `/conversations/${conversationId}/messages`, { body: "two" });
      expect(second.statusCode).toBe(201);
      expect(await inbox(alice)).toMatchObject([{ requestState: "accepted", unreadCount: 2 }]);
    });
  });

  describe("no answer", () => {
    /** Everything the requester can read about their request. */
    async function seenByRequester(bob: Member, alice: Member) {
      const { at, ...state } = await connection(bob, alice);
      const { items } = await list(bob, "outgoing");
      const { connectionAnswers } = await badges(bob);
      return {
        state,
        sent: typeof at,
        items: items.map((item) => ({ state: item.state, keys: Object.keys(item).sort() })),
        connectionAnswers,
        again: outcome(await ask(bob, alice)),
      };
    }

    it("reads the same for the requester when unopened, ignored or reported", async () => {
      const act: Array<(alice: Member, bob: Member) => Promise<unknown>> = [
        async () => undefined,
        (alice, bob) => answer(alice, bob, "ignored"),
        (alice, bob) =>
          call(alice, "POST", `/users/${bob.id}/connection/reports`, { reason: "spam" }),
      ];
      const seen = [];
      for (const doIt of act) {
        const [alice, bob] = await pair();
        await ask(bob, alice);
        const events: string[] = [];
        subscribeToInbox(bob.id, { readyState: 1, send: (e: string) => events.push(e) } as never);
        await doIt(alice, bob);
        seen.push({ ...(await seenByRequester(bob, alice)), events: events.length });
        // Later, too.
        await age(alice, bob, 31);
        seen.push(await seenByRequester(bob, alice));
      }
      expect(seen[0]).toMatchObject({
        state: { state: "outgoing" },
        items: [{ state: "waiting" }],
        again: "409 already_requested",
        events: 0,
      });
      expect(seen[2]).toEqual(seen[0]);
      expect(seen[4]).toEqual(seen[0]);
      expect(seen[1]).toMatchObject({ state: { state: "none", canRequest: true }, items: [{ state: "expired" }] });
      expect(seen[3]).toEqual(seen[1]);
      expect(seen[5]).toEqual(seen[1]);
    });

    it("lets the recipient accept an ignored request until it expires", async () => {
      const [alice, bob] = await pair();
      await ask(bob, alice);
      expect(read(await answer(alice, bob, "ignored"))).toMatchObject({
        state: "incoming",
        ignored: true,
      });
      expect((await list(alice, "incoming")).items).toEqual([]);
      expect(await badges(alice)).toMatchObject({ connectionRequests: 0 });
      expect(outcome(await answer(alice, bob, "ignored"))).toBe("409 request_not_pending");
      await age(alice, bob, 31);
      expect(await connection(alice, bob)).toMatchObject({ state: "none", canRequest: true });
      expect(outcome(await answer(alice, bob, "accepted"))).toBe("409 request_not_pending");
      await age(alice, bob, 29);
      expect(outcome(await answer(alice, bob, "accepted"))).toBe("200");
    });

    it("keeps an expired request in the list for 30 days, then drops it", async () => {
      const [alice, bob] = await pair();
      await ask(bob, alice);
      await age(alice, bob, 59);
      expect((await list(bob, "outgoing")).items).toMatchObject([{ state: "expired" }]);
      expect((await list(alice, "incoming")).items).toEqual([]);
      await age(alice, bob, 61);
      expect((await list(bob, "outgoing")).items).toEqual([]);
    });

    it("lets a member ask twice in a row, 30 days apart, then no more", async () => {
      const [alice, bob] = await pair();
      await ask(bob, alice);
      await end(bob, alice);
      // Taking it back is not a way around the delay.
      expect(await connection(bob, alice)).toMatchObject({
        state: "none",
        requestBlocker: "request_too_soon",
      });
      expect(outcome(await ask(bob, alice))).toBe("409 request_too_soon");
      await age(alice, bob, 31);
      expect((await ask(bob, alice)).statusCode).toBe(201);
      await age(alice, bob, 400);
      expect(outcome(await ask(bob, alice))).toBe("409 request_too_soon");
      // Alice never asked: she can, and Bob has a clean slate.
      expect((await ask(alice, bob)).statusCode).toBe(201);
      expect((await ask(bob, alice)).statusCode).toBe(200);
      expect(await rowOf(alice, bob)).toMatchObject({ status: "accepted", unansweredCount: 0 });
    });

    it("erases the notes nobody can read any more", async () => {
      const [alice, bob] = await pair();
      const [carol, dave] = await pair();
      await ask(bob, alice);
      await ask(dave, carol);
      await age(alice, bob, 31);
      expect(await eraseExpiredNotes(db as never, { dryRun: true })).toBeGreaterThanOrEqual(1);
      expect((await rowOf(alice, bob))?.note).toBe(NOTE);
      await eraseExpiredNotes(db as never, { dryRun: false });
      expect((await rowOf(alice, bob))?.note).toBeNull();
      expect((await rowOf(carol, dave))?.note).toBe(NOTE);
    });
  });

  describe("leaving", () => {
    it("removes the connection for both, silently, and lets either ask again at once", async () => {
      const [alice, bob] = await connected();
      let told = 0;
      subscribeToInbox(bob.id, { readyState: 1, send: () => (told += 1) } as never);
      expect((await end(alice, bob)).statusCode).toBe(204);
      expect(told).toBe(0);
      expect((await list(bob, "accepted")).items).toEqual([]);
      expect(await connection(bob, alice)).toMatchObject({ state: "none", canRequest: true });
      expect(outcome(await end(alice, bob))).toBe("404 connection_not_found");
      // The conversation stays open.
      expect(await inbox(bob)).toMatchObject([{ canSend: true }]);
      expect((await ask(bob, alice)).statusCode).toBe(201);
    });

    it("does not let the recipient take back someone else's request", async () => {
      const [alice, bob] = await pair();
      await ask(bob, alice);
      expect(outcome(await end(alice, bob))).toBe("404 connection_not_found");
      expect((await end(bob, alice)).statusCode).toBe(204);
      expect((await list(alice, "incoming")).items).toEqual([]);
      expect(await rowOf(alice, bob)).toMatchObject({ status: "cancelled", note: null });
    });
  });

  describe("a block", () => {
    it("removes the connection, and unblocking does not bring it back", async () => {
      const [alice, bob] = await connected();
      await call(bob, "POST", `/users/${alice.id}/block`);
      expect((await list(alice, "accepted")).items).toEqual([]);
      expect(await connection(alice, bob)).toMatchObject({
        state: "none",
        requestBlocker: "blocked",
      });
      for (const [from, to] of [[alice, bob], [bob, alice]] as const) {
        expect(outcome(await ask(from, to))).toBe("403 blocked");
      }
      await call(bob, "DELETE", `/users/${alice.id}/block`);
      expect(await connection(alice, bob)).toMatchObject({ state: "none", canRequest: true });
    });

    it.each(["recipient", "requester"] as const)("cancels a request, set by the %s", async (who) => {
      const [alice, bob] = await pair();
      await ask(bob, alice);
      const [blocker, blocked] = who === "recipient" ? [alice, bob] : [bob, alice];
      await call(blocker, "POST", `/users/${blocked.id}/block`);
      expect(await rowOf(alice, bob)).toMatchObject({ status: "cancelled", note: null });
      expect(await badges(alice)).toMatchObject({ connectionRequests: 0 });
      expect(outcome(await answer(alice, bob, "accepted"))).toBe("409 request_not_pending");
    });

    it("wins over a request sent at the same time", async () => {
      for (let i = 0; i < 5; i += 1) {
        const [alice, bob] = await pair();
        await Promise.all([ask(bob, alice), call(alice, "POST", `/users/${bob.id}/block`)]);
        expect((await rowOf(alice, bob))?.status ?? "cancelled").toBe("cancelled");
      }
    });
  });

  describe("lists", () => {
    it("shows requests with something in common first, then the newest", async () => {
      const alice = await member();
      const [helper, ...strangers] = await Promise.all([member(), member(), member()]);
      await answerQuestion(helper!, alice);
      await askWithoutNote(helper!, alice);
      for (const stranger of strangers) await ask(stranger, alice);
      await age(alice, helper!, 5);
      await age(alice, strangers[0]!, 2);
      const { items } = await list(alice, "incoming");
      expect(items.map((item) => item.member.id)).toEqual([
        helper!.id,
        strangers[1]!.id,
        strangers[0]!.id,
      ]);
    });

    it("pages the crew by 24, whoever asked", async () => {
      const alice = await member();
      const others = await Promise.all(
        Array.from({ length: CONNECTIONS_PAGE_SIZE + 1 }, () => member()),
      );
      await db.insert(memberConnections).values(
        others.map((other, index) => ({
          pairKey: directKeyFor(alice.id, other.id),
          ...(index % 2 ?
            { requesterId: alice.id, recipientId: other.id }
          : { requesterId: other.id, recipientId: alice.id }),
          status: "accepted" as const,
          respondedAt: new Date(Date.now() - index * 60_000),
        })),
      );
      const [first, second] = [await list(alice, "accepted"), await list(alice, "accepted", 2)];
      expect(first.pagination).toEqual({ page: 1, limit: CONNECTIONS_PAGE_SIZE, hasMore: true });
      expect(second.pagination.hasMore).toBe(false);
      expect([...first.items, ...second.items].map((item) => item.member.id)).toEqual(
        others.map((other) => other.id),
      );
    });
  });

  describe("reports", () => {
    it("shows the note to admins, who can erase it", async () => {
      const [alice, bob] = await pair();
      const admin = await member({ role: "admin" });
      const report = (reason = "spam", extra = {}) =>
        call(alice, "POST", `/users/${bob.id}/connection/reports`, { reason, ...extra });
      expect(outcome(await report())).toBe("409 request_not_pending");
      await ask(bob, alice);
      const mine = await call(bob, "POST", `/users/${alice.id}/connection/reports`, { reason: "spam" });
      expect(outcome(mine)).toBe("409 request_not_pending");

      const created = await report("harassment", { details: "Il insiste" });
      expect(created.statusCode).toBe(201);
      expect(outcome(await report())).toBe("409 already_reported");
      const { id } = read<{ item: { id: string } }>(created).item;
      const find = async () =>
        read<AdminChatReportsResponse>(await call(admin, "GET", "/admin/chat-reports?status=all")).items.find(
          (item) => item.id === id,
        );
      expect(await find()).toMatchObject({
        source: "connection_request",
        details: "Il insiste",
        reportedUser: { id: bob.id },
        connectionRequest: { note: NOTE, erasedSince: false },
      });
      expect(await find()).not.toHaveProperty("conversationId");

      const closed = await call(admin, "PATCH", `/admin/chat-reports/${id}`, {
        status: "resolved",
        deleteMessage: true,
      });
      expect(closed.statusCode).toBe(200);
      // The report keeps what was written, the request does not.
      expect(await find()).toMatchObject({ connectionRequest: { note: NOTE, erasedSince: true } });
      expect(await connection(alice, bob)).toMatchObject({ state: "incoming" });
      expect(await connection(alice, bob)).not.toHaveProperty("note");
    });

    it("can block in the same step", async () => {
      const [alice, bob] = await pair();
      await ask(bob, alice);
      const res = await call(alice, "POST", `/users/${bob.id}/connection/reports`, {
        reason: "spam",
        block: true,
      });
      expect(read(res)).toMatchObject({ blocked: true });
      expect(await rowOf(alice, bob)).toMatchObject({ status: "cancelled" });
    });
  });

  describe("who sees my crew", () => {
    const shown = { connectionsVisibility: "connections" } as const;
    /** Already in each other's crew. The last one is the newest. */
    async function link(owner: Member, others: Member[]) {
      await db.insert(memberConnections).values(
        others.map((other, index) => ({
          pairKey: directKeyFor(owner.id, other.id),
          ...(index % 2 ?
            { requesterId: owner.id, recipientId: other.id }
          : { requesterId: other.id, recipientId: owner.id }),
          status: "accepted" as const,
          respondedAt: new Date(Date.now() - (others.length - index) * 60_000),
        })),
      );
    }
    const crewOf = (viewer: Member, owner: Member, page = 1) =>
      call(viewer, "GET", `/users/${owner.id}/connections?page=${page}`);
    const names = async (viewer: Member, owner: Member) =>
      read<UserConnectionsResponse>(await crewOf(viewer, owner)).items.map((item) => item.id);

    it("is only me at first, is saved, and stays private", async () => {
      const [alice, visitor] = await pair();
      const mine = async () =>
        read<AuthMeResponse>(await call(alice, "GET", "/auth/me")).connectionsVisibility;
      const choose = (connectionsVisibility: string) =>
        call(alice, "PATCH", "/users/me", { connectionsVisibility });
      expect(await mine()).toBe("only_me");
      expect(outcome(await choose("everyone"))).toBe("400 invalid_body");
      expect((await choose("connections")).statusCode).toBe(200);
      expect(await mine()).toBe("connections");
      // Another change of the profile leaves it alone.
      await call(alice, "PATCH", "/users/me", { contactPolicy: "nobody" });
      expect(await mine()).toBe("connections");
      const { profile } = read<PublicUserResponse>(await call(visitor, "GET", `/users/${alice.id}`));
      expect(profile).not.toHaveProperty("connectionsVisibility");
    });

    it("opens to the people in it only, once it is shown", async () => {
      const [alice, bob] = await pair();
      const [carol, stranger] = [await member(shown), await member(shown)];
      await link(alice, [bob, carol]);
      expect(outcome(await crewOf(bob, alice))).toBe("403 forbidden");

      await call(alice, "PATCH", "/users/me", { connectionsVisibility: "connections" });
      // Bob keeps his own private, and still reads hers.
      expect(await names(bob, alice)).toEqual([carol.id]);
      expect(outcome(await crewOf(stranger, alice))).toBe("403 forbidden");
      // A request that waits is not a connection.
      await ask(stranger, alice);
      expect(outcome(await crewOf(stranger, alice))).toBe("403 forbidden");
      expect((await app.inject({ method: "GET", url: `/users/${alice.id}/connections` })).statusCode).toBe(401);
      // One's own crew has its own route.
      expect(outcome(await crewOf(alice, alice))).toBe("400 self_connection");

      await end(alice, bob);
      expect(outcome(await crewOf(bob, alice))).toBe("403 forbidden");
    });

    it("leaves out whoever hides theirs, without a word about it", async () => {
      const [alice, bob] = [await member(shown), await member(shown)];
      const [carol, hidden] = [await member(shown), await member()];
      await link(alice, [bob, carol, hidden]);
      const body = read<UserConnectionsResponse>(await crewOf(bob, alice));
      expect(body).toEqual({
        items: [{ id: carol.id, displayName: "Member" }],
        pagination: { page: 1, limit: CONNECTIONS_PAGE_SIZE, hasMore: false },
      });
      await call(hidden, "PATCH", "/users/me", { connectionsVisibility: "connections" });
      expect(await names(bob, alice)).toEqual([hidden.id, carol.id]);
      await call(carol, "PATCH", "/users/me", { connectionsVisibility: "only_me" });
      expect(await names(bob, alice)).toEqual([hidden.id]);
    });

    it.each(["the viewer", "the other member"] as const)(
      "leaves out someone with a block set by %s",
      async (who) => {
        const [alice, bob, carol] = [await member(shown), await member(shown), await member(shown)];
        await link(alice, [bob, carol]);
        const [blocker, blocked] = who === "the viewer" ? [bob, carol] : [carol, bob];
        await call(blocker, "POST", `/users/${blocked.id}/block`);
        expect(await names(bob, alice)).toEqual([]);
        expect(await names(carol, alice)).toEqual([]);
      },
    );

    it("fills its pages with the people the viewer can see", async () => {
      const [alice, bob] = [await member(shown), await member(shown)];
      const others = await Promise.all(
        Array.from({ length: CONNECTIONS_PAGE_SIZE + 6 }, (_, index) =>
          member(index % 6 === 0 ? {} : shown),
        ),
      );
      const visible = others.filter((_, index) => index % 6 !== 0);
      expect(visible).toHaveLength(CONNECTIONS_PAGE_SIZE + 1);
      await link(alice, [...others, bob]);
      const pages = await Promise.all(
        [1, 2].map(async (page) => read<UserConnectionsResponse>(await crewOf(bob, alice, page))),
      );
      expect(pages.map((body) => [body.items.length, body.pagination.hasMore])).toEqual([
        [CONNECTIONS_PAGE_SIZE, true],
        [1, false],
      ]);
      expect(pages.flatMap((body) => body.items.map((item) => item.id))).toEqual(
        visible.map((other) => other.id).reverse(),
      );
    });
  });

  it("changes nothing on the CV: no right to a +1, same public profile, nothing published", async () => {
    const [alice, bob] = await pair();
    const eligibility = async () =>
      read(await call(bob, "GET", `/users/${alice.id}/certifications/eligibility`));
    const profile = async () => read(await call(bob, "GET", `/users/${alice.id}`));
    const before = [await eligibility(), await profile()];
    await ask(bob, alice);
    await answer(alice, bob, "accepted");
    expect([await eligibility(), await profile()]).toEqual(before);
    const row = await rowOf(alice, bob);
    const published = await db
      .select()
      .from(outboxEvents)
      .where(inArray(outboxEvents.aggregateId, [row!.id, alice.id, bob.id]));
    expect(published).toEqual([]);
  });

  it("counts a shared project before a question, for both", async () => {
    const [alice, bob] = await pair();
    await answerQuestion(alice, bob);
    const [project] = await db
      .insert(projects)
      .values({ ownerId: alice.id, title: "Bike map", summary: "A map" })
      .returning({ id: projects.id });
    await db
      .insert(projectContributors)
      .values({ projectId: project!.id, userId: bob.id, status: "accepted" });
    for (const [viewer, other] of [[alice, bob], [bob, alice]] as const) {
      expect((await connection(viewer, other)).context).toEqual({
        kind: "project",
        id: project!.id,
        title: "Bike map",
      });
    }
  });
});
