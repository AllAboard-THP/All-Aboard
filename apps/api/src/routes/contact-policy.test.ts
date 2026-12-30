import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  AuthMeResponse,
  ContactPolicy,
  ConversationInboxItem,
  MessagesListResponse,
  MyBlocksResponse,
  PublicUserResponse,
  UserContactResponse,
  UserRole,
} from "@allaboard/types";

import { buildApp } from "../app";
import { conversations, helpRequests, responses, userBlocks, users } from "../db/schema";
import { directKeyFor } from "../services/conversations";
import { ensureMigrated } from "../test/ensure-migrated.js";

type Member = { id: string };

/** Docs/product/connections.md, slice 2. */
describe.skipIf(!process.env.DATABASE_URL)("contact setting and blocks (database)", () => {
  let pool: pg.Pool;
  let db: ReturnType<typeof drizzle>;
  let app: Awaited<ReturnType<typeof buildApp>>;

  async function member(contactPolicy?: ContactPolicy, role: UserRole = "student"): Promise<Member> {
    const [row] = await db
      .insert(users)
      .values({
        email: `contact-${randomUUID()}@test.local`,
        role,
        fullName: "Member",
        ...(contactPolicy ? { contactPolicy } : {}),
      })
      .returning({ id: users.id });
    return row!;
  }

  function call(
    user: Member,
    method: "GET" | "POST" | "PATCH" | "DELETE",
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

  const open = (sender: Member, recipient: Member) =>
    call(sender, "POST", "/conversations", { recipientId: recipient.id });
  async function openId(sender: Member, recipient: Member): Promise<string> {
    const res = await open(sender, recipient);
    expect(res.statusCode).toBeLessThan(300);
    return read<{ item: { id: string } }>(res).item.id;
  }
  const send = (user: Member, conversationId: string, body = "Hello") =>
    call(user, "POST", `/conversations/${conversationId}/messages`, { body });
  const thread = async (user: Member, conversationId: string) =>
    read<MessagesListResponse>(await call(user, "GET", `/conversations/${conversationId}/messages`));
  const inbox = async (user: Member) =>
    read<{ items: ConversationInboxItem[] }>(await call(user, "GET", "/conversations")).items;
  const contact = async (viewer: Member, other: Member) =>
    read<UserContactResponse>(await call(viewer, "GET", `/users/${other.id}/contact`));
  const blocks = async (user: Member) =>
    read<MyBlocksResponse>(await call(user, "GET", "/me/blocks")).items;
  const choose = (user: Member, contactPolicy: string) =>
    call(user, "PATCH", "/users/me", { contactPolicy });

  /** `helper` answers a question of `author`. */
  async function answerQuestion(helper: Member, author: Member) {
    const [question] = await db
      .insert(helpRequests)
      .values({ title: "N+1 queries in Rails", authorId: author.id })
      .returning({ id: helpRequests.id });
    await db
      .insert(responses)
      .values({ helpRequestId: question!.id, authorId: helper.id, body: "Use includes" });
  }

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    db = drizzle(pool);
    await ensureMigrated(process.env.DATABASE_URL!);
    app = await buildApp({ pool });
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  describe("who can contact me first", () => {
    it("is everyone at first, is saved, and stays private", async () => {
      const [user, visitor] = [await member(), await member()];
      const me = async () => read<AuthMeResponse>(await call(user, "GET", "/auth/me")).contactPolicy;
      expect(await me()).toBe("everyone");

      expect((await choose(user, "friends")).statusCode).toBe(400);
      const saved = await choose(user, "shared_context");
      expect(read<{ item: { contactPolicy: string } }>(saved).item.contactPolicy).toBe("shared_context");
      expect(await me()).toBe("shared_context");
      // Another change of the profile leaves it alone.
      await call(user, "PATCH", "/users/me", { headline: "Rails" });
      expect(await me()).toBe("shared_context");

      const { profile } = read<PublicUserResponse>(await call(visitor, "GET", `/users/${user.id}`));
      expect(profile).not.toHaveProperty("contactPolicy");
    });

    it.each(["nobody", "shared_context"] as const)(
      "%s: refuses a stranger before anything is created",
      async (policy) => {
        const [sender, recipient] = [await member(), await member(policy)];
        expect(await contact(sender, recipient)).toEqual({
          blockedByMe: false,
          contactBlocker: "contact_not_allowed",
        });
        const res = await open(sender, recipient);
        expect(res.statusCode).toBe(403);
        expect(read(res)).toEqual({ error: "contact_not_allowed" });
        const created = await db
          .select({ id: conversations.id })
          .from(conversations)
          .where(eq(conversations.directKey, directKeyFor(sender.id, recipient.id)));
        expect(created).toEqual([]);
      },
    );

    it("shared_context: lets someone who helped them ask, as a request", async () => {
      const [sender, recipient] = [await member(), await member("shared_context")];
      await answerQuestion(sender, recipient);
      expect(await contact(sender, recipient)).toEqual({ blockedByMe: false });

      const id = await openId(sender, recipient);
      expect(await thread(sender, id)).toMatchObject({ canSend: true, nextMessageIsRequest: true });
      expect((await send(sender, id)).statusCode).toBe(201);
      expect(await inbox(recipient)).toMatchObject([{ id, requestState: "pending" }]);

      // Helping is not enough for "nobody".
      const closed = await member("nobody");
      await answerQuestion(sender, closed);
      expect((await open(sender, closed)).statusCode).toBe(403);
    });

    it("nobody: people they dealt with, and admins, still write to the inbox", async () => {
      const recipient = await member("nobody");
      const [helped, admin] = [await member(), await member(undefined, "admin")];
      await answerQuestion(recipient, helped);
      for (const sender of [helped, admin]) {
        expect(await contact(sender, recipient)).toEqual({ blockedByMe: false });
        expect((await send(sender, await openId(sender, recipient))).statusCode).toBe(201);
      }
      expect((await inbox(recipient)).map((item) => item.requestState)).toEqual([
        "accepted",
        "accepted",
      ]);
    });

    it("nobody: they can still write to others, who can answer", async () => {
      const [quiet, other] = [await member("nobody"), await member()];
      const id = await openId(quiet, other);
      expect((await send(quiet, id)).statusCode).toBe(201);
      expect(await contact(other, quiet)).toEqual({ blockedByMe: false, reportConversationId: id });
      expect((await send(other, id, "Hi")).statusCode).toBe(201);
      expect((await send(other, id, "And again")).statusCode).toBe(201);
    });

    it("applies to a conversation opened before the change and still empty", async () => {
      const [sender, recipient] = [await member(), await member()];
      const id = await openId(sender, recipient);
      await choose(recipient, "nobody");

      const refused = await thread(sender, id);
      expect(refused).toMatchObject({ canSend: false, sendBlocker: "contact_not_allowed" });
      expect(refused).not.toHaveProperty("nextMessageIsRequest");
      expect(await contact(sender, recipient)).toMatchObject({ contactBlocker: "contact_not_allowed" });
      const res = await send(sender, id);
      expect(res.statusCode).toBe(403);
      expect(read(res)).toEqual({ error: "contact_not_allowed" });
      // The conversation itself can still be opened.
      expect((await open(sender, recipient)).statusCode).toBe(200);

      await choose(recipient, "everyone");
      expect((await send(sender, id)).statusCode).toBe(201);
    });

    it.each(["pending", "ignored"] as const)(
      "leaves a request already received alone (%s), and says nothing about it to its sender",
      async (state) => {
        const [sender, recipient] = [await member(), await member()];
        const id = await openId(sender, recipient);
        const { item } = read<{ item: { id: string } }>(await send(sender, id));
        if (state === "ignored") {
          await call(recipient, "PATCH", `/conversations/${id}/request`, { status: "ignored" });
        }
        await choose(recipient, "nobody");

        expect(await thread(sender, id)).toMatchObject({ canSend: false, sendBlocker: "request_pending" });
        expect(await contact(sender, recipient)).toEqual({ blockedByMe: false });
        expect(read(await send(sender, id, "Hey?"))).toEqual({ error: "request_pending" });

        // Taken back: writing again is a new first message.
        await call(sender, "DELETE", `/conversations/${id}/messages/${item.id}`);
        expect(await thread(sender, id)).toMatchObject({
          canSend: false,
          sendBlocker: "contact_not_allowed",
        });
        expect(read(await send(sender, id, "Hey?"))).toEqual({ error: "contact_not_allowed" });
      },
    );

    it("keeps an accepted request open after the change", async () => {
      const [sender, recipient] = [await member(), await member()];
      const id = await openId(sender, recipient);
      await send(sender, id);
      await choose(recipient, "nobody");
      const accepted = await call(recipient, "PATCH", `/conversations/${id}/request`, {
        status: "accepted",
      });
      expect(accepted.statusCode).toBe(200);
      expect(await contact(sender, recipient)).toEqual({ blockedByMe: false });
      expect((await send(sender, id, "Thanks")).statusCode).toBe(201);
    });
  });

  describe("blocked members", () => {
    it("lists the people the viewer blocked, newest first, until they unblock them", async () => {
      const [viewer, first, second] = [await member(), await member(), await member()];
      expect(await blocks(viewer)).toEqual([]);
      for (const other of [first, second]) await call(viewer, "POST", `/users/${other.id}/block`);
      // Fixed dates: the order must not depend on the clock.
      await db
        .update(userBlocks)
        .set({ createdAt: new Date("2026-12-01T10:00:00Z") })
        .where(eq(userBlocks.blockedId, first.id));

      const listed = await blocks(viewer);
      expect(listed.map((item) => item.id)).toEqual([second.id, first.id]);
      expect(listed[1]).toEqual({
        id: first.id,
        displayName: "Member",
        blockedAt: "2026-12-01T10:00:00.000Z",
      });
      // The blocked person sees neither the block nor the list.
      expect(await blocks(first)).toEqual([]);

      await call(viewer, "DELETE", `/users/${second.id}/block`);
      expect((await blocks(viewer)).map((item) => item.id)).toEqual([first.id]);
    });

    it("tells each side what they can do from the profile", async () => {
      const [viewer, other] = [await member(), await member()];
      await call(viewer, "POST", `/users/${other.id}/block`);
      expect(await contact(viewer, other)).toEqual({ blockedByMe: true, contactBlocker: "blocked" });
      expect(await contact(other, viewer)).toEqual({ blockedByMe: false, contactBlocker: "blocked" });

      // Unblocking restores nothing: they are strangers again.
      await call(viewer, "DELETE", `/users/${other.id}/block`);
      expect(await contact(viewer, other)).toEqual({ blockedByMe: false });
      expect(await thread(other, await openId(other, viewer))).toMatchObject({
        nextMessageIsRequest: true,
      });
    });

    it("needs a session", async () => {
      const { id } = await member();
      for (const url of ["/me/blocks", `/users/${id}/contact`]) {
        expect((await app.inject({ method: "GET", url })).statusCode).toBe(401);
      }
    });
  });

  describe("reporting from the profile", () => {
    it("offers a conversation only once the member wrote in it", async () => {
      const [viewer, other] = [await member(), await member()];
      const id = await openId(other, viewer);
      // The viewer must not learn that someone opened a conversation without writing.
      expect(await contact(viewer, other)).toEqual({ blockedByMe: false });

      const { item } = read<{ item: { id: string } }>(await send(other, id, "Buy this"));
      expect(await contact(viewer, other)).toMatchObject({ reportConversationId: id });
      // The author has nothing to report.
      expect(await contact(other, viewer)).toEqual({ blockedByMe: false });

      // Taking the message back does not take the report away, and neither does a block.
      await call(other, "DELETE", `/conversations/${id}/messages/${item.id}`);
      await call(viewer, "POST", `/users/${other.id}/block`);
      expect(await contact(viewer, other)).toEqual({
        blockedByMe: true,
        contactBlocker: "blocked",
        reportConversationId: id,
      });
      const report = await call(viewer, "POST", `/conversations/${id}/reports`, { reason: "spam" });
      expect(report.statusCode).toBe(201);
    });

    it("answers 404 for an unknown member and 400 for oneself", async () => {
      const viewer = await member();
      for (const id of [randomUUID(), "bob"]) {
        expect((await call(viewer, "GET", `/users/${id}/contact`)).statusCode).toBe(404);
      }
      expect((await call(viewer, "GET", `/users/${viewer.id}/contact`)).statusCode).toBe(400);
    });
  });
});
