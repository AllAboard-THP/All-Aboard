import { randomUUID } from "node:crypto";
import pg from "pg";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  ResourceVotesResponse,
  UserResourceScoreResponse,
} from "@allaboard/types";
import { buildApp } from "../app";
import { seedUsers } from "../db/seed";
import {
  helpRequests,
  outboxEvents,
  resources,
  resourceVotes,
  responses,
  subjects,
  users,
} from "../db/schema";
import { ensureMigrated } from "../test/ensure-migrated.js";
import {
  RESOURCE_VOTE_CHANGED,
  RESOURCE_VOTES_PER_DAY,
} from "./resource-votes";

const seedPassword =
  process.env.DEV_SEED_PASSWORD?.trim() ||
  process.env.MVP_LOGIN_PASSWORD?.trim() ||
  "";

describe.skipIf(!process.env.DATABASE_URL || !seedPassword)(
  "resource votes (database)",
  () => {
    let pool: pg.Pool;
    let db: ReturnType<typeof drizzle>;
    let app: Awaited<ReturnType<typeof buildApp>>;
    const run = randomUUID().slice(0, 8);

    type Member = { id: string; email: string };

    async function createUser(name: string): Promise<Member> {
      const email = `vote-${name}-${run}@test.local`;
      await seedUsers(db, [
        { email, role: "student", password: seedPassword, fullName: `${name} ${run}` },
      ]);
      const [row] = await db
        .select({ id: users.id, email: users.email })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      return row!;
    }

    async function createSubject(): Promise<string> {
      const slug = `votes-${randomUUID().slice(0, 12)}`;
      const [row] = await db
        .insert(subjects)
        .values({ name: slug, slug })
        .returning({ id: subjects.id });
      return row!.id;
    }

    async function createResource(
      author: Member,
      subjectId: string | null,
      status: "pending" | "published" = "published",
    ): Promise<string> {
      const [row] = await db
        .insert(resources)
        .values({
          title: `Resource ${randomUUID()}`,
          body: "Body",
          userId: author.id,
          subjectId,
          status,
        })
        .returning({ id: resources.id });
      return row!.id;
    }

    /** `member` asked a help request on the subject. */
    async function askOn(member: Member, subjectId: string) {
      const [row] = await db
        .insert(helpRequests)
        .values({ title: `Help ${randomUUID()}`, authorId: member.id, subjectId })
        .returning({ id: helpRequests.id });
      return row!.id;
    }

    function auth(user: Member) {
      return { authorization: `Bearer ${app.jwt.sign({ sub: user.id })}` };
    }

    function vote(user: Member, resourceId: string, payload: Record<string, unknown>) {
      return app.inject({
        method: "PUT",
        url: `/resources/${resourceId}/vote`,
        headers: auth(user),
        payload,
      });
    }

    async function getVotes(resourceId: string, user?: Member) {
      const res = await app.inject({
        method: "GET",
        url: `/resources/${resourceId}/votes`,
        ...(user ? { headers: auth(user) } : {}),
      });
      return { status: res.statusCode, body: JSON.parse(res.payload) as ResourceVotesResponse };
    }

    async function voteEvent(resourceId: string, voterId: string) {
      const [row] = await db
        .select()
        .from(resourceVotes)
        .where(
          and(eq(resourceVotes.resourceId, resourceId), eq(resourceVotes.voterId, voterId)),
        );
      const events = await db
        .select()
        .from(outboxEvents)
        .where(
          and(
            eq(outboxEvents.eventType, RESOURCE_VOTE_CHANGED),
            eq(outboxEvents.aggregateId, row!.id),
          ),
        );
      return events;
    }

    beforeAll(async () => {
      pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
      db = drizzle(pool);
      await ensureMigrated(process.env.DATABASE_URL!);
      app = await buildApp({ pool, evaluateModeration: async () => true });
    });

    afterAll(async () => {
      await app.close();
      await pool.end();
    });

    it("shows counts to anonymous readers, without the vote", async () => {
      const author = await createUser("anon-author");
      const subjectId = await createSubject();
      const resourceId = await createResource(author, subjectId);
      const { status, body } = await getVotes(resourceId);
      expect(status).toBe(200);
      expect(body.up).toBe(0);
      expect(body.down).toBe(0);
      expect(body.viewer).toEqual({ canVote: false, blocker: "anonymous" });
    });

    it("lets an eligible member vote, switch with a reason and withdraw", async () => {
      const author = await createUser("author");
      const voter = await createUser("voter");
      const subjectId = await createSubject();
      const resourceId = await createResource(author, subjectId);
      await askOn(voter, subjectId);

      const before = await getVotes(resourceId, voter);
      expect(before.body.viewer).toEqual({ canVote: true });

      const up = await vote(voter, resourceId, { value: 1 });
      expect(up.statusCode).toBe(200);
      const upBody = JSON.parse(up.payload) as ResourceVotesResponse;
      expect(upBody.up).toBe(1);
      expect(upBody.viewer.vote?.value).toBe(1);
      let events = await voteEvent(resourceId, voter.id);
      expect(events).toHaveLength(1);
      expect(events[0]!.payload).toMatchObject({ value: 1, voterId: voter.id });

      // Switch: same row, event overwritten and reopened.
      await db
        .update(outboxEvents)
        .set({ processedAt: new Date() })
        .where(eq(outboxEvents.id, events[0]!.id));
      const down = await vote(voter, resourceId, {
        value: -1,
        reason: "outdated",
        comment: "  Uses removed APIs  ",
      });
      expect(down.statusCode).toBe(200);
      const downBody = JSON.parse(down.payload) as ResourceVotesResponse;
      expect(downBody.up).toBe(0);
      expect(downBody.down).toBe(1);
      expect(downBody.downReasons.outdated).toBe(1);
      expect(downBody.viewer.vote).toMatchObject({
        value: -1,
        reason: "outdated",
        comment: "Uses removed APIs",
      });
      events = await voteEvent(resourceId, voter.id);
      expect(events).toHaveLength(1);
      expect(events[0]!.payload).toMatchObject({ value: -1 });
      expect(events[0]!.processedAt).toBeNull();

      const withdraw = await app.inject({
        method: "DELETE",
        url: `/resources/${resourceId}/vote`,
        headers: auth(voter),
      });
      expect(withdraw.statusCode).toBe(204);
      const after = await getVotes(resourceId, voter);
      expect(after.body.down).toBe(0);
      expect(after.body.viewer.vote).toBeUndefined();
      events = await voteEvent(resourceId, voter.id);
      expect(events[0]!.payload).toMatchObject({ value: null });

      const again = await app.inject({
        method: "DELETE",
        url: `/resources/${resourceId}/vote`,
        headers: auth(voter),
      });
      expect(again.statusCode).toBe(404);

      // Voting again reactivates the same row.
      const revote = await vote(voter, resourceId, { value: 1 });
      expect(revote.statusCode).toBe(200);
      expect((JSON.parse(revote.payload) as ResourceVotesResponse).up).toBe(1);
    });

    it("counts members who answered on the subject as eligible", async () => {
      const author = await createUser("ans-author");
      const asker = await createUser("ans-asker");
      const answerer = await createUser("ans-answerer");
      const subjectId = await createSubject();
      const resourceId = await createResource(author, subjectId);
      const helpRequestId = await askOn(asker, subjectId);
      await db
        .insert(responses)
        .values({ helpRequestId, body: "Try this", authorId: answerer.id });
      const res = await vote(answerer, resourceId, { value: 1 });
      expect(res.statusCode).toBe(200);
    });

    it("refuses members without activity on the subject", async () => {
      const author = await createUser("ne-author");
      const outsider = await createUser("ne-outsider");
      const subjectId = await createSubject();
      const otherSubject = await createSubject();
      const resourceId = await createResource(author, subjectId);
      await askOn(outsider, otherSubject);

      const { body } = await getVotes(resourceId, outsider);
      expect(body.viewer).toEqual({ canVote: false, blocker: "not_eligible" });
      const res = await vote(outsider, resourceId, { value: 1 });
      expect(res.statusCode).toBe(403);
      expect(JSON.parse(res.payload)).toEqual({ error: "not_eligible" });
    });

    it("refuses votes on resources without a subject", async () => {
      const author = await createUser("ns-author");
      const voter = await createUser("ns-voter");
      await askOn(voter, await createSubject());
      const resourceId = await createResource(author, null);
      const res = await vote(voter, resourceId, { value: 1 });
      expect(res.statusCode).toBe(403);
    });

    it("refuses a vote on one's own resource", async () => {
      const author = await createUser("self-author");
      const subjectId = await createSubject();
      await askOn(author, subjectId);
      const resourceId = await createResource(author, subjectId);
      const { body } = await getVotes(resourceId, author);
      expect(body.viewer).toEqual({ canVote: false, blocker: "self_vote" });
      const res = await vote(author, resourceId, { value: 1 });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.payload)).toEqual({ error: "self_vote" });
    });

    it("hides votes on resources that are not published", async () => {
      const author = await createUser("pend-author");
      const voter = await createUser("pend-voter");
      const subjectId = await createSubject();
      await askOn(voter, subjectId);
      const resourceId = await createResource(author, subjectId, "pending");
      expect((await getVotes(resourceId, voter)).status).toBe(404);
      expect((await vote(voter, resourceId, { value: 1 })).statusCode).toBe(404);
    });

    it("requires a reason on -1 and rejects one on +1", async () => {
      const author = await createUser("rs-author");
      const voter = await createUser("rs-voter");
      const subjectId = await createSubject();
      await askOn(voter, subjectId);
      const resourceId = await createResource(author, subjectId);
      expect((await vote(voter, resourceId, { value: -1 })).statusCode).toBe(400);
      expect(
        (await vote(voter, resourceId, { value: 1, reason: "outdated" })).statusCode,
      ).toBe(400);
      expect(
        (await vote(voter, resourceId, { value: -1, reason: "boring" })).statusCode,
      ).toBe(400);
      expect((await vote(voter, resourceId, { value: 2 })).statusCode).toBe(400);
    });

    it("rejects a comment caught by moderation", async () => {
      const author = await createUser("mod-author");
      const voter = await createUser("mod-voter");
      const subjectId = await createSubject();
      await askOn(voter, subjectId);
      const resourceId = await createResource(author, subjectId);
      const res = await vote(voter, resourceId, {
        value: -1,
        reason: "low_quality",
        comment: "what the fuck",
      });
      expect(res.statusCode).toBe(422);
      expect(JSON.parse(res.payload)).toEqual({ error: "comment_rejected" });
    });

    it("rate limits vote actions per member", async () => {
      const author = await createUser("rl-author");
      const voter = await createUser("rl-voter");
      const subjectId = await createSubject();
      await askOn(voter, subjectId);
      for (let i = 0; i < RESOURCE_VOTES_PER_DAY; i += 1) {
        const resourceId = await createResource(author, subjectId);
        expect((await vote(voter, resourceId, { value: 1 })).statusCode).toBe(200);
      }
      const extra = await createResource(author, subjectId);
      const res = await vote(voter, extra, { value: 1 });
      expect(res.statusCode).toBe(429);
    });

    it("scores the author's published resources on the profile", async () => {
      const author = await createUser("score-author");
      const fan = await createUser("score-fan");
      const critic = await createUser("score-critic");
      const subjectId = await createSubject();
      await askOn(fan, subjectId);
      await askOn(critic, subjectId);
      const first = await createResource(author, subjectId);
      const second = await createResource(author, subjectId);
      await createResource(author, subjectId, "pending");
      await vote(fan, first, { value: 1 });
      await vote(fan, second, { value: 1 });
      await vote(critic, first, { value: -1, reason: "incorrect" });

      const res = await app.inject({
        method: "GET",
        url: `/users/${author.id}/resource-score`,
      });
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.payload) as UserResourceScoreResponse).toEqual({
        up: 2,
        down: 1,
        resources: 2,
      });
    });
  },
);
