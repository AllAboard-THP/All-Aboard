import { randomUUID } from "node:crypto";
import pg from "pg";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../app";
import { seedUsers } from "../db/seed";
import { users } from "../db/schema";
import { ensureMigrated } from "../test/ensure-migrated.js";

const seedPassword =
  process.env.DEV_SEED_PASSWORD?.trim() ||
  process.env.MVP_LOGIN_PASSWORD?.trim() ||
  "";

type Method = "GET" | "POST" | "PATCH" | "DELETE";

const PUBLIC: [string, string][] = [
  ["/users/abc", "user_not_found"],
  ["/resources/abc", "not_found"],
  ["/help-requests/abc", "not_found"],
];

/** Bodies are valid, so that the id is what gets refused. */
const SIGNED_IN: [Method, string, string, Record<string, unknown>?][] = [
  ["PATCH", "/resources/abc", "not_found", { title: "New title" }],
  ["DELETE", "/resources/abc", "not_found"],
  ["PATCH", "/help-requests/abc", "not_found", { title: "New title" }],
  ["DELETE", "/help-requests/abc", "not_found"],
  ["POST", "/help-requests/abc/help-mentor", "not_found"],
  ["POST", "/help-requests/abc/responses", "not_found", { body: "An answer" }],
  ["PATCH", "/help-requests/abc/responses/abc", "not_found", { body: "An answer" }],
  ["DELETE", "/help-requests/abc/responses/abc", "not_found"],
  ["POST", "/help-requests/abc/likes", "not_found"],
  ["POST", "/help-requests/abc/bookmarks", "not_found"],
  ["GET", "/conversations/abc/messages", "conversation_not_found"],
  ["POST", "/conversations/abc/messages", "conversation_not_found", { body: "Hello" }],
  ["GET", "/conversations/abc/ws-token", "conversation_not_found"],
  ["PATCH", "/conversations/abc/read", "conversation_not_found"],
  ["DELETE", "/auth/passkey/credentials/abc", "not_found"],
  ["POST", "/mentor/resources/abc/approve", "not_found"],
  ["POST", "/mentor/resources/abc/reject", "not_found"],
  ["POST", "/admin/moderation/help-requests/abc/approve", "not_found"],
  ["POST", "/admin/moderation/help-requests/abc/reject", "not_found"],
  ["POST", "/admin/moderation/responses/abc/approve", "not_found"],
  ["POST", "/admin/moderation/responses/abc/reject", "not_found"],
  ["PATCH", "/admin/denylist-patterns/abc", "not_found", { active: true }],
  ["DELETE", "/admin/denylist-patterns/abc", "not_found"],
  ["POST", "/admin/users/abc/promote-admin", "not_found", { admin: true }],
  ["POST", "/admin/users/abc/promote-mentor", "not_found"],
  ["PATCH", "/admin/subject-requests/abc", "not_found", { status: "approved" }],
];

describe.skipIf(!process.env.DATABASE_URL || !seedPassword)(
  "malformed ids (database)",
  () => {
    let pool: pg.Pool;
    let app: Awaited<ReturnType<typeof buildApp>>;
    let token: string;
    const email = `malformed-ids-${randomUUID().slice(0, 8)}@test.local`;

    beforeAll(async () => {
      await ensureMigrated(process.env.DATABASE_URL!);
      pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
      const db = drizzle(pool);
      await seedUsers(db, [
        { email, role: "admin", password: seedPassword, fullName: "Malformed Ids" },
      ]);
      const [admin] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email));
      app = await buildApp({ pool });
      await app.ready();
      token = app.jwt.sign({ sub: admin!.id, role: "admin" });
    });

    afterAll(async () => {
      await app?.close();
      await pool?.end();
    });

    it.each(PUBLIC)("GET %s signed out answers 404 %s", async (url, error) => {
      const res = await app.inject({ method: "GET", url });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toEqual({ error });
    });

    it.each(SIGNED_IN)("%s %s answers 404 %s", async (method, url, error, payload) => {
      const res = await app.inject({
        method,
        url,
        headers: { authorization: `Bearer ${token}` },
        ...(payload ? { payload } : {}),
      });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toEqual({ error });
    });

    it("does not find a profile from an email address", async () => {
      const res = await app.inject({
        method: "GET",
        url: `/users/${encodeURIComponent(email)}`,
      });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toEqual({ error: "user_not_found" });
    });

    // The query used to fail in an unhandled rejection, which stopped the process.
    it("closes the chat socket of a malformed conversation id", async () => {
      const ws = await app.injectWS(`/conversations/abc/ws?token=${encodeURIComponent(token)}`);
      const code = await new Promise((resolve) => ws.on("close", resolve));
      expect(code).toBe(4403);
    });
  },
);
