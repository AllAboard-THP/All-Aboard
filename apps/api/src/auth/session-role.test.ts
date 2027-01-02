import { randomUUID } from "node:crypto";
import type { UserRole } from "@allaboard/types";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../app.js";
import { ensureMigrated } from "../test/ensure-migrated.js";
import { helpRequests, resources, users } from "../db/schema.js";

const databaseUrl = process.env.DATABASE_URL;

/**
 * The role of an open session follows the database: every token below keeps the
 * role it was signed with, only the `users` row changes.
 */
describe.skipIf(!databaseUrl)("session role", () => {
  let pool: pg.Pool;
  let app: Awaited<ReturnType<typeof buildApp>>;
  const run = randomUUID().slice(0, 8);

  const db = () => drizzle(pool);

  beforeAll(async () => {
    await ensureMigrated(databaseUrl!);
    pool = new pg.Pool({ connectionString: databaseUrl });
    app = await buildApp({ pool });
    await app.ready();
  });

  afterAll(async () => {
    await app?.close();
    await pool?.end();
  });

  async function member(name: string, role: UserRole) {
    const [row] = await db()
      .insert(users)
      .values({ email: `role-${name}-${run}@test.local`, role })
      .returning({ id: users.id });
    const id = row!.id;
    const authorization = `Bearer ${app.jwt.sign({ sub: id, role })}`;
    return {
      id,
      get: async (url: string) =>
        (await app.inject({ method: "GET", url, headers: { authorization } })).statusCode,
      setRole: (next: UserRole) => db().update(users).set({ role: next }).where(eq(users.id, id)),
    };
  }

  it("opens the admin routes right after a promotion", async () => {
    const user = await member("promoted", "student");
    expect(await user.get("/admin/dashboard")).toBe(403);
    await user.setRole("admin");
    expect(await user.get("/admin/dashboard")).toBe(200);
    expect(await user.get("/admin/chat-reports")).toBe(200);
  });

  it("closes the admin routes right after a demotion", async () => {
    const user = await member("demoted", "admin");
    expect(await user.get("/admin/dashboard")).toBe(200);
    await user.setRole("student");
    expect(await user.get("/admin/dashboard")).toBe(403);
    expect(await user.get("/admin/chat-reports")).toBe(403);
  });

  it("closes the admin routes when the account is deleted", async () => {
    const user = await member("deleted", "admin");
    expect(await user.get("/admin/dashboard")).toBe(200);
    await db().delete(users).where(eq(users.id, user.id));
    expect(await user.get("/admin/dashboard")).toBe(403);
  });

  it("applies to the mentor space", async () => {
    const user = await member("mentor", "student");
    expect(await user.get("/mentor/dashboard")).toBe(403);
    await user.setRole("mentor");
    expect(await user.get("/mentor/dashboard")).toBe(200);
  });

  it("applies to public routes that show more to an admin", async () => {
    const author = await member("author", "student");
    const viewer = await member("viewer", "admin");
    const [request] = await db()
      .insert(helpRequests)
      .values({ title: `Flagged ${run}`, authorId: author.id, flaggedForModeration: true })
      .returning({ id: helpRequests.id });
    const [resource] = await db()
      .insert(resources)
      .values({
        userId: author.id,
        title: `Pending ${run}`,
        body: "Not published yet",
        status: "pending",
      })
      .returning({ id: resources.id });
    const urls = [`/help-requests/${request!.id}`, `/resources/${resource!.id}`];

    for (const url of urls) expect(await viewer.get(url)).toBe(200);
    await viewer.setRole("student");
    for (const url of urls) expect(await viewer.get(url)).toBe(404);
  });

  it("answers 500, not 401, when the role cannot be read", async () => {
    const broken = new pg.Pool({ connectionString: databaseUrl });
    const brokenApp = await buildApp({ pool: broken });
    await brokenApp.ready();
    const token = brokenApp.jwt.sign({ sub: randomUUID(), role: "admin" });
    await broken.end();
    const res = await brokenApp.inject({
      method: "GET",
      url: "/admin/dashboard",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(500);
    await brokenApp.close();
  });
});
