import { randomUUID } from "node:crypto";
import pg from "pg";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { resourceTerms } from "@allaboard/blockchain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../app";
import { seedUsers } from "../db/seed";
import { helpRequests, outboxEvents, resources, subjects, users } from "../db/schema";
import { ensureMigrated } from "../test/ensure-migrated.js";
import { fakeIntuitionChain } from "../test/fake-intuition-chain.js";
import { publishBackoffMs } from "./certification-publisher";
import {
  enqueueResourceTerms,
  processResourceEvents,
  RESOURCE_PUBLISHED_EVENT,
} from "./resource-publisher";

const seedPassword =
  process.env.DEV_SEED_PASSWORD?.trim() ||
  process.env.MVP_LOGIN_PASSWORD?.trim() ||
  "";

const ORIGIN = "https://dev.allaboard.fr";

describe.skipIf(!process.env.DATABASE_URL || !seedPassword)(
  "resource terms publisher (database)",
  () => {
    let pool: pg.Pool;
    let db: ReturnType<typeof drizzle>;
    let app: Awaited<ReturnType<typeof buildApp>>;
    const run = randomUUID().slice(0, 8);

    async function createUser(name: string, role: "student" | "mentor" = "student") {
      const email = `resterms-${name}-${run}@test.local`;
      await seedUsers(db, [{ email, role, password: seedPassword, fullName: `${name} ${run}` }]);
      const [row] = await db
        .select({ id: users.id, email: users.email })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      return row!;
    }

    async function createSubject() {
      const slug = `resterms-${randomUUID().slice(0, 12)}`;
      const [row] = await db.insert(subjects).values({ name: slug, slug }).returning({ id: subjects.id });
      return row!.id;
    }

    async function createResource(
      authorId: string,
      status: "pending" | "published" | "rejected" = "published",
      subjectId: string | null = null,
    ) {
      const [row] = await db
        .insert(resources)
        .values({ title: `Resource ${randomUUID()}`, body: "Body", userId: authorId, subjectId, status })
        .returning();
      return row!;
    }

    async function event(resourceId: string) {
      const [row] = await db
        .select()
        .from(outboxEvents)
        .where(
          and(
            eq(outboxEvents.eventType, RESOURCE_PUBLISHED_EVENT),
            eq(outboxEvents.aggregateId, resourceId),
          ),
        );
      return row ?? null;
    }

    async function resourceRow(id: string) {
      const [row] = await db.select().from(resources).where(eq(resources.id, id));
      return row!;
    }

    const savedFlag = process.env.INTUITION_RESOURCE_VOTES_ENABLED;

    beforeAll(async () => {
      process.env.INTUITION_RESOURCE_VOTES_ENABLED = "true";
      pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
      db = drizzle(pool);
      await ensureMigrated(process.env.DATABASE_URL!);
      app = await buildApp({ pool, evaluateModeration: async () => false });
    });

    afterAll(async () => {
      if (savedFlag === undefined) delete process.env.INTUITION_RESOURCE_VOTES_ENABLED;
      else process.env.INTUITION_RESOURCE_VOTES_ENABLED = savedFlag;
      await app.close();
      await pool.end();
    });

    it("creates the useful claim and the authorship once, then skips", async () => {
      const author = await createUser("author");
      const resource = await createResource(author.id);
      await enqueueResourceTerms(db, resource.id);
      const fake = fakeIntuitionChain();

      const first = await processResourceEvents(db, fake.chain, {
        profileOrigin: ORIGIN,
        onlyIds: [resource.id],
      });
      expect(first.published).toBe(1);

      const terms = resourceTerms({ profileOrigin: ORIGIN, resourceId: resource.id, authorId: author.id });
      expect(fake.terms.has(terms.claim.id)).toBe(true);
      expect(fake.terms.has(terms.authorship.id)).toBe(true);
      const saved = await resourceRow(resource.id);
      expect(saved.claimTripleId).toBe(terms.claim.id);
      expect(saved.authorshipTripleId).toBe(terms.authorship.id);
      expect(saved.termsTxHash).toMatch(/^0x[0-9a-f]{64}$/);
      expect(saved.termsPublishedAt).not.toBeNull();
      expect((await event(resource.id))?.processedAt).not.toBeNull();

      // Reopened (a vote, a second approval): nothing more on-chain.
      await enqueueResourceTerms(db, resource.id);
      const calls = fake.calls.atoms.length + fake.calls.triples.length;
      const second = await processResourceEvents(db, fake.chain, {
        profileOrigin: ORIGIN,
        onlyIds: [resource.id],
      });
      expect(second).toMatchObject({ published: 0, skippedAlreadyPublished: 1 });
      expect(fake.calls.atoms.length + fake.calls.triples.length).toBe(calls);
    });

    it("queues nothing while resource votes on-chain are off", async () => {
      process.env.INTUITION_RESOURCE_VOTES_ENABLED = "false";
      try {
        const mentor = await createUser("mentor-off", "mentor");
        const voter = await createUser("voter-off");
        const subjectId = await createSubject();
        await db.insert(helpRequests).values({ title: `Help ${randomUUID()}`, authorId: voter.id, subjectId });
        const res = await app.inject({
          method: "POST",
          url: "/resources",
          headers: { authorization: `Bearer ${app.jwt.sign({ sub: mentor.id, role: "mentor" })}` },
          payload: { title: `Off resource ${run}`, body: "Body", subjectId },
        });
        expect(res.statusCode).toBe(201);
        const { item } = JSON.parse(res.payload) as { item: { id: string } };
        const voted = await app.inject({
          method: "PUT",
          url: `/resources/${item.id}/vote`,
          headers: { authorization: `Bearer ${app.jwt.sign({ sub: voter.id })}` },
          payload: { value: 1 },
        });
        // The vote still counts in Postgres.
        expect(voted.statusCode).toBe(200);
        expect((JSON.parse(voted.payload) as { up: number }).up).toBe(1);
        expect(await event(item.id)).toBeNull();
      } finally {
        process.env.INTUITION_RESOURCE_VOTES_ENABLED = "true";
      }
    });

    it("skips a resource that is no longer published", async () => {
      const author = await createUser("rejected");
      const resource = await createResource(author.id, "rejected");
      await enqueueResourceTerms(db, resource.id);
      const fake = fakeIntuitionChain();

      const result = await processResourceEvents(db, fake.chain, {
        profileOrigin: ORIGIN,
        onlyIds: [resource.id],
      });
      expect(result.skippedNotPublished).toBe(1);
      expect(fake.calls.atoms).toHaveLength(0);
      expect((await resourceRow(resource.id)).termsPublishedAt).toBeNull();
    });

    it("backs off after an error, then creates only what is missing", async () => {
      const author = await createUser("retry");
      const resource = await createResource(author.id);
      await enqueueResourceTerms(db, resource.id);
      const fake = fakeIntuitionChain();
      fake.failOnce("insufficient funds");
      const t0 = new Date("2026-12-18T10:00:00Z");

      const failed = await processResourceEvents(db, fake.chain, {
        profileOrigin: ORIGIN,
        onlyIds: [resource.id],
        now: () => t0,
      });
      expect(failed.errors).toBe(1);
      const row = await resourceRow(resource.id);
      expect(row).toMatchObject({ publishAttempts: 1, publishError: "insufficient funds" });
      expect(row.nextPublishAt?.getTime()).toBe(t0.getTime() + publishBackoffMs(1));

      const early = await processResourceEvents(db, fake.chain, {
        profileOrigin: ORIGIN,
        onlyIds: [resource.id],
        now: () => t0,
      });
      expect(early.deferred).toBe(1);

      const later = new Date(t0.getTime() + publishBackoffMs(1) + 1);
      const retried = await processResourceEvents(db, fake.chain, {
        profileOrigin: ORIGIN,
        onlyIds: [resource.id],
        now: () => later,
      });
      expect(retried.published).toBe(1);
      expect(await resourceRow(resource.id)).toMatchObject({ publishError: null, nextPublishAt: null });
    });

    it("queues the terms when a mentor publishes a resource directly", async () => {
      const mentor = await createUser("mentor", "mentor");
      const subjectId = await createSubject();
      const res = await app.inject({
        method: "POST",
        url: "/resources",
        headers: { authorization: `Bearer ${app.jwt.sign({ sub: mentor.id, role: "mentor" })}` },
        payload: { title: `Mentor resource ${run}`, body: "Body", subjectId },
      });
      expect(res.statusCode).toBe(201);
      const { item } = JSON.parse(res.payload) as { item: { id: string; status: string } };
      expect(item.status).toBe("published");
      expect(await event(item.id)).not.toBeNull();
    });

    it("queues the terms on the first vote of a resource published before", async () => {
      const author = await createUser("old-author");
      const voter = await createUser("voter");
      const subjectId = await createSubject();
      await db.insert(helpRequests).values({ title: `Help ${randomUUID()}`, authorId: voter.id, subjectId });
      const old = await createResource(author.id, "published", subjectId);
      const withTerms = await createResource(author.id, "published", subjectId);
      await db
        .update(resources)
        .set({
          termsPublishedAt: new Date(),
          claimTripleId: `0x${"11".repeat(32)}`,
          authorshipTripleId: `0x${"22".repeat(32)}`,
        })
        .where(eq(resources.id, withTerms.id));

      const vote = (resourceId: string) =>
        app.inject({
          method: "PUT",
          url: `/resources/${resourceId}/vote`,
          headers: { authorization: `Bearer ${app.jwt.sign({ sub: voter.id })}` },
          payload: { value: 1 },
        });
      expect((await vote(old.id)).statusCode).toBe(200);
      expect((await vote(withTerms.id)).statusCode).toBe(200);
      expect(await event(old.id)).not.toBeNull();
      expect(await event(withTerms.id)).toBeNull();
    });
  },
);
