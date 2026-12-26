import { randomUUID } from "node:crypto";
import pg from "pg";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Resource } from "@allaboard/types";
import { buildApp } from "../app";
import { seedUsers } from "../db/seed";
import {
  helpRequests,
  mentorSubjects,
  resources,
  responses,
  subjects,
  users,
} from "../db/schema";
import { ensureMigrated } from "../test/ensure-migrated.js";

const seedPassword =
  process.env.DEV_SEED_PASSWORD?.trim() ||
  process.env.MVP_LOGIN_PASSWORD?.trim() ||
  "";

const EMAIL_ADDRESS = /[\w.+-]+@[\w-]+\.\w+/g;

describe.skipIf(!process.env.DATABASE_URL || !seedPassword)(
  "author identity in responses (database)",
  () => {
    type Member = { id: string; email: string; fullName: string; role: "student" | "mentor" };

    let pool: pg.Pool;
    let db: ReturnType<typeof drizzle>;
    let app: Awaited<ReturnType<typeof buildApp>>;
    let author: Member;
    let mentor: Member;
    let subjectId: string;
    const run = randomUUID().slice(0, 8);

    async function createUser(name: string, role: Member["role"]): Promise<Member> {
      const email = `identity-${name.toLowerCase()}-${run}@test.local`;
      const fullName = `${name} ${run}`;
      await seedUsers(db, [{ email, role, password: seedPassword, fullName }]);
      const [row] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      return { id: row!.id, email, fullName, role };
    }

    async function createResource(owner: Member, status: "pending" | "published") {
      const [row] = await db
        .insert(resources)
        .values({
          title: `Resource ${randomUUID()}`,
          body: "Body",
          userId: owner.id,
          subjectId,
          status,
        })
        .returning({ id: resources.id, title: resources.title });
      return row!;
    }

    /** Session token as issued at login: `sub` is the user id. */
    function auth(member: Member) {
      const token = app.jwt.sign({ sub: member.id, role: member.role });
      return { authorization: `Bearer ${token}` };
    }

    /** Successful response, checked for email addresses. */
    async function call<T>(
      method: "GET" | "POST" | "PATCH",
      url: string,
      options: { as?: Member; payload?: Record<string, unknown> } = {},
    ): Promise<T> {
      const res = await app.inject({
        method,
        url,
        ...(options.as ? { headers: auth(options.as) } : {}),
        ...(options.payload ? { payload: options.payload } : {}),
      });
      expect(res.statusCode, `${method} ${url}`).toBeLessThan(300);
      expect(res.payload.match(EMAIL_ADDRESS), `${method} ${url}`).toBeNull();
      return JSON.parse(res.payload) as T;
    }

    beforeAll(async () => {
      pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
      db = drizzle(pool);
      await ensureMigrated(process.env.DATABASE_URL!);
      app = await buildApp({ pool });
      author = await createUser("Ada", "student");
      mentor = await createUser("Grace", "mentor");
      const slug = `identity-${run}`;
      const [subject] = await db
        .insert(subjects)
        .values({ name: slug, slug })
        .returning({ id: subjects.id });
      subjectId = subject!.id;
      await db.insert(mentorSubjects).values({ userId: mentor.id, subjectId });
    });

    afterAll(async () => {
      await app.close();
      await pool.end();
    });

    it("gives the author's user id and name on public resources", async () => {
      const { id, title } = await createResource(author, "published");
      const expected = { id, authorId: author.id, authorDisplayName: author.fullName };

      const list = await call<{ items: Resource[] }>(
        "GET",
        `/resources?q=${encodeURIComponent(title)}`,
      );
      expect(list.items).toHaveLength(1);
      expect(list.items[0]).toMatchObject(expected);

      const detail = await call<{ item: Resource }>("GET", `/resources/${id}`);
      expect(detail.item).toMatchObject(expected);
    });

    it("gives the same author when a resource is created, edited and reviewed", async () => {
      const expected = { authorId: author.id, authorDisplayName: author.fullName };
      const created = await call<{ item: Resource }>("POST", "/resources", {
        as: author,
        payload: { title: `Resource ${randomUUID()}`, body: "Body", subjectId },
      });
      expect(created.item).toMatchObject({ ...expected, status: "pending" });
      const url = `/resources/${created.item.id}`;

      const updated = await call<{ item: Resource }>("PATCH", url, {
        as: author,
        payload: { body: "Edited" },
      });
      expect(updated.item).toMatchObject({ ...expected, body: "Edited" });

      const own = await createResource(mentor, "published");
      const dashboard = await call<{
        myResources: Resource[];
        pendingResources: Resource[];
      }>("GET", "/mentor/dashboard", { as: mentor });
      expect(dashboard.myResources.find((r) => r.id === own.id)?.authorId).toBe(mentor.id);
      expect(
        dashboard.pendingResources.find((r) => r.id === created.item.id),
      ).toMatchObject(expected);

      const approved = await call<{ item: Resource }>(
        "POST",
        `/mentor${url}/approve`,
        { as: mentor },
      );
      expect(approved.item).toMatchObject({ ...expected, status: "published" });
    });

    it("shows an unpublished resource to its author only", async () => {
      const { id } = await createResource(author, "pending");
      const stranger = await createUser("Alan", "student");

      const own = await call<{ item: Resource }>("GET", `/resources/${id}`, { as: author });
      expect(own.item.authorId).toBe(author.id);

      for (const headers of [{}, auth(stranger)]) {
        const res = await app.inject({ method: "GET", url: `/resources/${id}`, headers });
        expect(res.statusCode).toBe(404);
      }
    });

    it("never gives the email stored on old help requests and responses", async () => {
      type Item = { id: string; authorId: string };
      const gone = `gone-${run}`;
      const title = `Old request ${run}`;
      const [asked, orphan] = await db
        .insert(helpRequests)
        .values([
          { title, authorId: author.email },
          { title: `${title} without account`, authorId: `${gone}@test.local` },
        ])
        .returning({ id: helpRequests.id });
      await db.insert(responses).values([
        { helpRequestId: asked!.id, body: "Old answer", authorId: mentor.email },
        { helpRequestId: asked!.id, body: "Lost answer", authorId: `${gone}@test.local` },
      ]);

      const feed = await call<{ items: Item[] }>("GET", `/feed?q=${encodeURIComponent(title)}`);
      expect(feed.items.find((item) => item.id === asked!.id)?.authorId).toBe(author.id);
      expect(feed.items.find((item) => item.id === orphan!.id)?.authorId).toBe(gone);

      const detail = await call<{ item: Item; responses: Item[] }>(
        "GET",
        `/help-requests/${asked!.id}`,
      );
      expect(detail.item.authorId).toBe(author.id);
      expect(detail.responses.map((item) => item.authorId).sort()).toEqual(
        [gone, mentor.id].sort(),
      );

      const posts = await call<{ items: Item[] }>("GET", `/users/${author.id}`);
      expect(posts.items.map((item) => item.authorId)).toEqual([author.id]);
      const answers = await call<{ items: Item[] }>("GET", `/users/${mentor.id}?tab=responses`);
      expect(answers.items.map((item) => item.authorId)).toEqual([mentor.id]);
    });
  },
);
