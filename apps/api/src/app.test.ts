import { randomUUID } from "node:crypto";
import pg from "pg";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { parse as parseYaml } from "yaml";
import { and, eq } from "drizzle-orm";
import type { AgentSummaryGenerateBody } from "@allaboard/types";
import { buildApp } from "./app";
import { ensureMigrated } from "./test/ensure-migrated.js";
import {
  defaultSeedUsers,
  defaultSeedSubjects,
  seedMentorSubjectsForAlice,
  seedSubjects,
  seedUsers,
} from "./db/seed";
import {
  helpRequests,
  mentorSubjects,
  outboxEvents,
  responses,
  subjects,
  users,
} from "./db/schema";
import {
  HELP_REQUEST_CREATED,
  HELP_REQUEST_SUMMARY_REQUESTED,
} from "./intuition/outbox";
import { processPendingSummaryEvents } from "./services/ai-summary-worker";
import { isOpenApiDocsEnabled } from "./openapi";
import { MESSAGE_AUDIO_MAX_BYTES } from "./services/message-media-upload-rules.js";
import { openConversation } from "./test/open-conversation.js";

function buildMultipartMessagePayload(
  fields: Record<string, string>,
  file: {
    fieldName?: string;
    filename: string;
    contentType: string;
    buffer: Buffer;
  },
): { payload: Buffer; contentType: string } {
  const boundary = `----AllAboardTest${Date.now()}`;
  const chunks: Buffer[] = [];

  for (const [key, value] of Object.entries(fields)) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\n` +
          `Content-Disposition: form-data; name="${key}"\r\n\r\n` +
          `${value}\r\n`,
      ),
    );
  }

  const fieldName = file.fieldName ?? "file";
  chunks.push(
    Buffer.from(
      `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="${fieldName}"; filename="${file.filename}"\r\n` +
        `Content-Type: ${file.contentType}\r\n\r\n`,
    ),
  );
  chunks.push(file.buffer);
  chunks.push(Buffer.from(`\r\n--${boundary}--\r\n`));

  return {
    payload: Buffer.concat(chunks),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

function mockWebmBuffer(extraBytes = 0): Buffer {
  return Buffer.concat([
    Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
    Buffer.alloc(extraBytes, 0x00),
  ]);
}

describe("api", () => {
  it("GET /health returns 200", async () => {
    const app = await buildApp({ pool: null });
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.payload)).toEqual({
      status: "ok",
      certificationPublisher: "off",
      memberAccounts: "off",
    });
    await app.close();
  });

  it("GET /feed returns 503 when database is not configured", async () => {
    const app = await buildApp({ pool: null });
    const res = await app.inject({ method: "GET", url: "/feed" });
    expect(res.statusCode).toBe(503);
    const body = JSON.parse(res.payload) as { error: string };
    expect(body.error).toBe("database_unavailable");
    await app.close();
  });

  it("POST /auth/login returns 503 when login is not configured (staging, no DB)", async () => {
    const prevPassword = process.env.MVP_LOGIN_PASSWORD;
    const prevAppEnv = process.env.APP_ENV;
    delete process.env.MVP_LOGIN_PASSWORD;
    process.env.APP_ENV = "staging";
    const app = await buildApp({ pool: null });
    try {
      const res = await app.inject({
        method: "POST",
        url: "/auth/login",
        payload: { email: "bob@dev.local", password: "any" },
      });
      expect(res.statusCode).toBe(503);
      const body = JSON.parse(res.payload) as { error: string };
      expect(body.error).toBe("login_not_configured");
    } finally {
      if (prevPassword !== undefined) {
        process.env.MVP_LOGIN_PASSWORD = prevPassword;
      } else {
        delete process.env.MVP_LOGIN_PASSWORD;
      }
      if (prevAppEnv !== undefined) {
        process.env.APP_ENV = prevAppEnv;
      } else {
        delete process.env.APP_ENV;
      }
      await app.close();
    }
  });

  it("GET /auth/me rejects old sessions even when the original token has no expiry", async () => {
    const app = await buildApp({ pool: null });
    await app.ready();
    try {
      const session = { sub: "bob", iat: Math.floor(Date.now() / 1000) - 86401 };
      const token = app.jwt.sign(session);
      const res = await app.inject({
        method: "GET",
        url: "/auth/me",
        headers: { authorization: `Bearer ${token}` },
      });
      expect(res.statusCode).toBe(401);
    } finally {
      await app.close();
    }
  });

  it("POST /auth/login sets Secure cookie when NODE_ENV is production", async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevAppEnv = process.env.APP_ENV;
    const prevJwt = process.env.JWT_SECRET;
    const prevPassword = process.env.MVP_LOGIN_PASSWORD;
    process.env.NODE_ENV = "production";
    process.env.APP_ENV = "development";
    process.env.JWT_SECRET = "test-jwt-secret-min-32-characters!!";
    process.env.MVP_LOGIN_PASSWORD = "test-login-password";
    const app = await buildApp({ pool: null });
    await app.ready();
    try {
      const res = await app.inject({
        method: "POST",
        url: "/auth/login",
        payload: { userId: "bob", password: "test-login-password" },
      });
      expect(res.statusCode).toBe(200);
      const setCookie = res.headers["set-cookie"];
      const cookieStr = Array.isArray(setCookie)
        ? setCookie.join("; ")
        : String(setCookie ?? "");
      expect(cookieStr.toLowerCase()).toContain("secure");
      const cookie = res.cookies.find((c) => c.name === "access_token")!;
      const claims = app.jwt.verify<{ iat: number; exp: number }>(cookie.value);
      expect(claims.exp - claims.iat).toBe(86400);
      expect(cookie.maxAge).toBe(86400);
    } finally {
      if (prevNodeEnv !== undefined) {
        process.env.NODE_ENV = prevNodeEnv;
      } else {
        delete process.env.NODE_ENV;
      }
      if (prevAppEnv !== undefined) {
        process.env.APP_ENV = prevAppEnv;
      } else {
        delete process.env.APP_ENV;
      }
      if (prevJwt !== undefined) {
        process.env.JWT_SECRET = prevJwt;
      } else {
        delete process.env.JWT_SECRET;
      }
      if (prevPassword !== undefined) {
        process.env.MVP_LOGIN_PASSWORD = prevPassword;
      } else {
        delete process.env.MVP_LOGIN_PASSWORD;
      }
      await app.close();
    }
  });

  it("POST /help-requests returns 503 when database is not configured", async () => {
    const app = await buildApp({ pool: null });
    await app.ready();
    const token = app.jwt.sign({ sub: "bob" });
    const res = await app.inject({
      method: "POST",
      url: "/help-requests",
      headers: { authorization: `Bearer ${token}` },
      payload: { title: "No database" },
    });
    expect(res.statusCode).toBe(503);
    const body = JSON.parse(res.payload) as { error: string };
    expect(body.error).toBe("database_unavailable");
    await app.close();
  });
});

describe("CORS", () => {
  it("does not set Access-Control-Allow-Origin when CORS_ALLOWED_ORIGINS is unset", async () => {
    const prev = process.env.CORS_ALLOWED_ORIGINS;
    delete process.env.CORS_ALLOWED_ORIGINS;
    const app = await buildApp({ pool: null });
    await app.ready();
    try {
      const getRes = await app.inject({
        method: "GET",
        url: "/health",
        headers: { origin: "https://staging.allaboard.fr" },
      });
      expect(getRes.statusCode).toBe(200);
      expect(getRes.headers["access-control-allow-origin"]).toBeUndefined();

      const optionsRes = await app.inject({
        method: "OPTIONS",
        url: "/health",
        headers: {
          origin: "https://staging.allaboard.fr",
          "access-control-request-method": "GET",
        },
      });
      expect(optionsRes.headers["access-control-allow-origin"]).toBeUndefined();
    } finally {
      if (prev !== undefined) {
        process.env.CORS_ALLOWED_ORIGINS = prev;
      }
      await app.close();
    }
  });

  it("sets CORS headers with credentials for allowed origin preflight", async () => {
    const prev = process.env.CORS_ALLOWED_ORIGINS;
    process.env.CORS_ALLOWED_ORIGINS = "https://staging.allaboard.fr";
    const app = await buildApp({ pool: null });
    await app.ready();
    try {
      const optionsRes = await app.inject({
        method: "OPTIONS",
        url: "/health",
        headers: {
          origin: "https://staging.allaboard.fr",
          "access-control-request-method": "GET",
        },
      });
      expect(optionsRes.headers["access-control-allow-origin"]).toBe(
        "https://staging.allaboard.fr",
      );
      expect(optionsRes.headers["access-control-allow-credentials"]).toBe(
        "true",
      );

      const getRes = await app.inject({
        method: "GET",
        url: "/health",
        headers: { origin: "https://staging.allaboard.fr" },
      });
      expect(getRes.statusCode).toBe(200);
      expect(getRes.headers["access-control-allow-origin"]).toBe(
        "https://staging.allaboard.fr",
      );
      expect(getRes.headers["access-control-allow-credentials"]).toBe(
        "true",
      );
    } finally {
      if (prev !== undefined) {
        process.env.CORS_ALLOWED_ORIGINS = prev;
      } else {
        delete process.env.CORS_ALLOWED_ORIGINS;
      }
      await app.close();
    }
  });

  it("does not reflect disallowed origins", async () => {
    const prev = process.env.CORS_ALLOWED_ORIGINS;
    process.env.CORS_ALLOWED_ORIGINS = "https://staging.allaboard.fr";
    const app = await buildApp({ pool: null });
    await app.ready();
    try {
      const optionsRes = await app.inject({
        method: "OPTIONS",
        url: "/health",
        headers: {
          origin: "https://evil.example.com",
          "access-control-request-method": "GET",
        },
      });
      expect(optionsRes.headers["access-control-allow-origin"]).toBeUndefined();
    } finally {
      if (prev !== undefined) {
        process.env.CORS_ALLOWED_ORIGINS = prev;
      } else {
        delete process.env.CORS_ALLOWED_ORIGINS;
      }
      await app.close();
    }
  });
});

const seedPassword =
  process.env.DEV_SEED_PASSWORD?.trim() ||
  process.env.MVP_LOGIN_PASSWORD?.trim() ||
  "";

describe.skipIf(!process.env.DATABASE_URL || !seedPassword)(
  "api with database",
  () => {
    let pool: pg.Pool;
    let db: ReturnType<typeof drizzle>;
    let app: Awaited<ReturnType<typeof buildApp>>;
    let bobUserId: string;
    let aliceUserId: string;
    let charlieUserId: string;

    beforeAll(async () => {
      pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
      db = drizzle(pool);
      await ensureMigrated(process.env.DATABASE_URL!);
      const specs = defaultSeedUsers();
      if (specs.length > 0) {
        await seedUsers(db, specs);
      }
      await seedSubjects(db, defaultSeedSubjects());
      await seedMentorSubjectsForAlice(db);
      await seedUsers(db, [
        {
          email: "charlie@dev.local",
          role: "student",
          password: seedPassword,
          fullName: "Charlie Student",
        },
      ]);

      const bobRows = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, "bob@dev.local"))
        .limit(1);
      const aliceRows = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, "alice@dev.local"))
        .limit(1);
      const charlieRows = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, "charlie@dev.local"))
        .limit(1);
      bobUserId = bobRows[0]!.id;
      aliceUserId = aliceRows[0]!.id;
      charlieUserId = charlieRows[0]!.id;

      app = await buildApp({ pool });
    });

    afterAll(async () => {
      await app.close();
      await pool.end();
    });

    it("GET /feed returns 200 with items array and pagination", async () => {
      const res = await app.inject({ method: "GET", url: "/feed" });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload) as {
        items: unknown[];
        pagination: { page: number; limit: number; total: number };
      };
      expect(Array.isArray(body.items)).toBe(true);
      expect(body.pagination.page).toBe(1);
      expect(typeof body.pagination.total).toBe("number");
    });

    it("GET /feed includes created item with tags", async () => {
      const title = `Feed tags ${Date.now()}`;
      const token = app.jwt.sign({ sub: "bob" });
      const createRes = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${token}` },
        payload: { title, tags: ["mentor", "rails"] },
      });
      expect(createRes.statusCode).toBe(201);

      const feedRes = await app.inject({ method: "GET", url: "/feed" });
      expect(feedRes.statusCode).toBe(200);
      const feed = JSON.parse(feedRes.payload) as {
        items: Array<{
          title: string;
          tags?: string[];
        }>;
      };
      const found = feed.items.find((i) => i.title === title);
      expect(found).toBeDefined();
      expect(found?.tags).toEqual(["mentor", "rails"]);
    });

    it("POST /auth/login rejects wrong password", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/auth/login",
        payload: { email: "bob@dev.local", password: "wrong" },
      });
      expect(res.statusCode).toBe(401);
      const body = JSON.parse(res.payload) as { error: string };
      expect(body.error).toBe("invalid_credentials");
    });

    it("POST /auth/login succeeds with email and password hash", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/auth/login",
        payload: { email: "bob@dev.local", password: seedPassword },
      });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload) as {
        ok: boolean;
        userId: string;
        role: string;
      };
      expect(body.ok).toBe(true);
      expect(body.role).toBe("student");
      expect(body.userId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
      const bobRows = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, "bob@dev.local"))
        .limit(1);
      expect(body.userId).toBe(bobRows[0]?.id);
      const setCookie = res.headers["set-cookie"];
      const cookieStr = Array.isArray(setCookie)
        ? setCookie.join("; ")
        : String(setCookie ?? "");
      expect(cookieStr).toContain("access_token=");
    });

    it("POST /auth/login returns 400 for invalid body", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/auth/login",
        payload: { userId: "" },
      });
      expect(res.statusCode).toBe(400);
      const body = JSON.parse(res.payload) as { error: string };
      expect(body.error).toBe("invalid_body");
    });

    it("POST /help-requests returns 401 without token", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/help-requests",
        payload: { title: "Need help with tests" },
      });
      expect(res.statusCode).toBe(401);
    });

    it("POST /help-requests returns 400 for invalid body", async () => {
      const token = app.jwt.sign({ sub: "bob" });
      const res = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${token}` },
        payload: { title: "" },
      });
      expect(res.statusCode).toBe(400);
      const body = JSON.parse(res.payload) as { error: string };
      expect(body.error).toBe("invalid_body");
    });

    it("POST /help-requests creates item when authorized", async () => {
      const title = `Vitest help ${Date.now()}`;
      const token = app.jwt.sign({ sub: "bob" });
      const res = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${token}` },
        payload: { title, tags: ["rails"] },
      });
      expect(res.statusCode).toBe(201);
      const body = JSON.parse(res.payload) as {
        item: { id: string; title: string; authorId: string };
      };
      expect(body.item.title).toBe(title);
      expect(body.item.authorId).toBe(bobUserId);
    });

    it("POST /help-requests enqueues help_request.created outbox event", async () => {
      const title = `Outbox on create ${Date.now()}`;
      const token = app.jwt.sign({ sub: "bob" });
      const res = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${token}` },
        payload: { title, tags: ["typescript"] },
      });
      expect(res.statusCode).toBe(201);
      const body = JSON.parse(res.payload) as { item: { id: string } };
      const db = drizzle(pool);
      const rows = await db
        .select()
        .from(outboxEvents)
        .where(eq(outboxEvents.aggregateId, body.item.id));
      expect(rows).toHaveLength(1);
      expect(rows[0]?.eventType).toBe(HELP_REQUEST_CREATED);
      const payload = rows[0]?.payload as {
        id: string;
        title: string;
        authorId: string;
        tags?: string[];
      };
      expect(payload.id).toBe(body.item.id);
      expect(payload.title).toBe(title);
      expect(payload.authorId).toBe(bobUserId);
      expect(payload.tags).toEqual(["typescript"]);
    });

    it("POST /help-requests returns 409 for duplicate title", async () => {
      const title = `Duplicate ${Date.now()}`;
      const token = app.jwt.sign({ sub: "alice" });
      const headers = { authorization: `Bearer ${token}` };
      const first = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers,
        payload: { title },
      });
      expect(first.statusCode).toBe(201);
      const second = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers,
        payload: { title: `   ${title}  ` },
      });
      expect(second.statusCode).toBe(409);
      const err = JSON.parse(second.payload) as { existingId: string };
      expect(typeof err.existingId).toBe("string");
    });

    it("POST /help-requests ignores a deleted request when it looks for duplicates", async () => {
      const title = `Deleted duplicate ${Date.now()}`;
      const headers = {
        authorization: `Bearer ${app.jwt.sign({ sub: "alice" })}`,
      };
      const post = () =>
        app.inject({
          method: "POST",
          url: "/help-requests",
          headers,
          payload: { title },
        });
      const first = await post();
      expect(first.statusCode).toBe(201);
      const { item } = JSON.parse(first.payload) as { item: { id: string } };
      const deleted = await app.inject({
        method: "DELETE",
        url: `/help-requests/${item.id}`,
        headers,
      });
      expect(deleted.statusCode).toBe(204);
      expect((await post()).statusCode).toBe(201);
    });

    it("POST /help-requests sends only the author to a request under moderation", async () => {
      const title = `Moderated duplicate ${Date.now()}`;
      const post = (sub: string) =>
        app.inject({
          method: "POST",
          url: "/help-requests",
          headers: { authorization: `Bearer ${app.jwt.sign({ sub })}` },
          payload: { title },
        });
      const first = await post("alice");
      const { item } = JSON.parse(first.payload) as { item: { id: string } };
      await db
        .update(helpRequests)
        .set({ flaggedForModeration: true })
        .where(eq(helpRequests.id, item.id));

      const again = await post("alice");
      expect(again.statusCode).toBe(409);
      expect(JSON.parse(again.payload)).toMatchObject({ existingId: item.id });
      // Bob would get a 404 on it.
      expect((await post("bob")).statusCode).toBe(201);
    });

    it("POST /help-requests gives no rubberduck hint to a described request", async () => {
      const headers = {
        authorization: `Bearer ${app.jwt.sign({ sub: "bob" })}`,
      };
      for (const extra of [
        { body: "Mon useEffect relance la requête en boucle." },
        { codeSnippet: "useEffect(load, [data]);", codeLanguage: "javascript" },
      ]) {
        const res = await app.inject({
          method: "POST",
          url: "/help-requests",
          headers,
          payload: { title: `Short ${Object.keys(extra)[0]} ${Date.now()}`, ...extra },
        });
        expect(res.statusCode).toBe(201);
        expect(JSON.parse(res.payload)).not.toHaveProperty("hints");
      }
    });

    it("POST /help-requests includes rubberduck hint for short titles", async () => {
      const token = app.jwt.sign({ sub: "bob" });
      const title = `Short ${Date.now()}`;
      const res = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${token}` },
        payload: { title },
      });
      expect(res.statusCode).toBe(201);
      const body = JSON.parse(res.payload) as {
        hints?: { rubberduckEligible?: boolean };
      };
      expect(body.hints?.rubberduckEligible).toBe(true);
    });

    it("POST /help-requests omits rubberduck hint for long titles", async () => {
      const token = app.jwt.sign({ sub: "bob" });
      const title = `This is a much longer help request title ${Date.now()}`;
      const res = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${token}` },
        payload: { title },
      });
      expect(res.statusCode).toBe(201);
      const body = JSON.parse(res.payload) as {
        hints?: { rubberduckEligible?: boolean };
      };
      expect(body.hints).toBeUndefined();
    });

    it("POST /help-requests maps agent routing to rubberduck hint", async () => {
      const agentApp = await buildApp({
        pool,
        evaluateRouting: async () => ({
          suggestRubberduckRedirect: true,
          reason: "agent_mock",
        }),
      });
      const token = agentApp.jwt.sign({ sub: "bob" });
      const title = `Agent routed long title ${Date.now()} with many words`;
      const res = await agentApp.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${token}` },
        payload: { title },
      });
      expect(res.statusCode).toBe(201);
      const body = JSON.parse(res.payload) as {
        hints?: { rubberduckEligible?: boolean };
      };
      expect(body.hints?.rubberduckEligible).toBe(true);
      await agentApp.close();
    });

    it("POST /help-requests omits rubberduck hint when agent declines redirect", async () => {
      const agentApp = await buildApp({
        pool,
        evaluateRouting: async () => ({
          suggestRubberduckRedirect: false,
          reason: "agent_mock",
        }),
      });
      const token = agentApp.jwt.sign({ sub: "bob" });
      const title = `Short ${Date.now()}`;
      const res = await agentApp.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${token}` },
        payload: { title },
      });
      expect(res.statusCode).toBe(201);
      const body = JSON.parse(res.payload) as {
        hints?: { rubberduckEligible?: boolean };
      };
      expect(body.hints).toBeUndefined();
      await agentApp.close();
    });

    it("POST /help-requests delegates routing to live agent when AGENT_URL is set", async () => {
      const { buildApp: buildAgentApp } = await import(
        "../../agent/src/app.js"
      );
      const liveAgent = await buildAgentApp();
      await liveAgent.listen({ port: 0, host: "127.0.0.1" });
      const address = liveAgent.server.address();
      if (!address || typeof address === "string") {
        throw new Error("agent listen address unavailable");
      }
      const prevAgentUrl = process.env.AGENT_URL;
      process.env.AGENT_URL = `http://127.0.0.1:${address.port}`;
      const apiWithAgent = await buildApp({ pool });
      try {
        const token = apiWithAgent.jwt.sign({ sub: "bob" });
        const title = `Short ${Date.now()}`;
        const res = await apiWithAgent.inject({
          method: "POST",
          url: "/help-requests",
          headers: { authorization: `Bearer ${token}` },
          payload: { title },
        });
        expect(res.statusCode).toBe(201);
        const body = JSON.parse(res.payload) as {
          hints?: { rubberduckEligible?: boolean };
        };
        expect(body.hints?.rubberduckEligible).toBe(true);
      } finally {
        if (prevAgentUrl === undefined) {
          delete process.env.AGENT_URL;
        } else {
          process.env.AGENT_URL = prevAgentUrl;
        }
        await apiWithAgent.close();
        await liveAgent.close();
      }
    });

    it("GET /help-requests/:id returns 404 for unknown id", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/help-requests/00000000-0000-0000-0000-000000000099",
      });
      expect(res.statusCode).toBe(404);
      const body = JSON.parse(res.payload) as { error: string };
      expect(body.error).toBe("not_found");
    });

    it("GET /help-requests/:id returns created item", async () => {
      const title = `Detail GET ${Date.now()}`;
      const token = app.jwt.sign({ sub: "bob", role: "student" });
      const createRes = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${token}` },
        payload: { title, tags: ["rails"] },
      });
      expect(createRes.statusCode).toBe(201);
      const created = JSON.parse(createRes.payload) as {
        item: { id: string; title: string };
      };

      const res = await app.inject({
        method: "GET",
        url: `/help-requests/${created.item.id}`,
      });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload) as {
        item: { id: string; title: string; tags?: string[] };
        responses: unknown[];
      };
      expect(body.item.id).toBe(created.item.id);
      expect(body.item.title).toBe(title);
      expect(body.item.tags).toEqual(["rails"]);
      expect(body.responses).toEqual([]);
    });

    it("POST /help-requests/:id/responses returns 401 without token", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/help-requests/00000000-0000-0000-0000-000000000099/responses",
        payload: { body: "Try without auth" },
      });
      expect(res.statusCode).toBe(401);
    });

    it("POST /help-requests/:id/responses returns 404 for unknown help request", async () => {
      const token = app.jwt.sign({ sub: "alice@dev.local", role: "mentor" });
      const res = await app.inject({
        method: "POST",
        url: "/help-requests/00000000-0000-0000-0000-000000000099/responses",
        headers: { authorization: `Bearer ${token}` },
        payload: { body: "Helpful answer" },
      });
      expect(res.statusCode).toBe(404);
      const body = JSON.parse(res.payload) as { error: string };
      expect(body.error).toBe("not_found");
    });

    it("POST /help-requests/:id/responses creates response and GET detail includes it", async () => {
      const title = `Responses thread ${Date.now()}`;
      const bobToken = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const createRes = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { title, tags: ["rails"] },
      });
      expect(createRes.statusCode).toBe(201);
      const created = JSON.parse(createRes.payload) as {
        item: { id: string };
      };

      const aliceToken = app.jwt.sign({
        sub: "alice@dev.local",
        role: "mentor",
      });
      const responseBody = "Voici une piste pour débloquer ton erreur.";
      const postRes = await app.inject({
        method: "POST",
        url: `/help-requests/${created.item.id}/responses`,
        headers: { authorization: `Bearer ${aliceToken}` },
        payload: { body: responseBody },
      });
      expect(postRes.statusCode).toBe(201);
      const posted = JSON.parse(postRes.payload) as {
        item: {
          id: string;
          helpRequestId: string;
          body: string;
          authorId: string;
        };
      };
      expect(posted.item.helpRequestId).toBe(created.item.id);
      expect(posted.item.body).toBe(responseBody);
      expect(posted.item.authorId).toBe(aliceUserId);

      const detailRes = await app.inject({
        method: "GET",
        url: `/help-requests/${created.item.id}`,
      });
      expect(detailRes.statusCode).toBe(200);
      const detail = JSON.parse(detailRes.payload) as {
        item: { authorProfileId?: string; authorDisplayName?: string };
        responses: Array<{
          id: string;
          body: string;
          authorId: string;
          authorProfileId?: string;
          authorDisplayName?: string;
        }>;
      };
      expect(detail.responses).toHaveLength(1);
      expect(detail.responses[0]?.id).toBe(posted.item.id);
      expect(detail.responses[0]?.body).toBe(responseBody);
      expect(detail.responses[0]?.authorId).toBe(aliceUserId);
      // author_id holds the uuid: the profile link and name must still resolve.
      expect(detail.responses[0]?.authorProfileId).toBe(aliceUserId);
      expect(detail.responses[0]?.authorDisplayName).toBeTruthy();
      expect(detail.item.authorProfileId).toBeTruthy();
      expect(detail.item.authorDisplayName).toBe("Bob Dev");
    });

    it("GET /help-requests/:id?filterByCertifications=true returns 401 without token", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/help-requests/00000000-0000-0000-0000-000000000099?filterByCertifications=true",
      });
      expect(res.statusCode).toBe(401);
      const body = JSON.parse(res.payload) as { error: string };
      expect(body.error).toBe("unauthorized");
    });

    it("GET /help-requests/:id?filterByCertifications=true returns 403 for student", async () => {
      const token = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const res = await app.inject({
        method: "GET",
        url: "/help-requests/00000000-0000-0000-0000-000000000099?filterByCertifications=true",
        headers: { authorization: `Bearer ${token}` },
      });
      expect(res.statusCode).toBe(403);
      const body = JSON.parse(res.payload) as { error: string };
      expect(body.error).toBe("forbidden");
    });

    it("GET /help-requests/:id filters responses by certification overlap for mentor", async () => {
      const title = `Cert filter ${Date.now()}`;
      const bobToken = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const createRes = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { title, tags: ["react", "rails"] },
      });
      expect(createRes.statusCode).toBe(201);
      const created = JSON.parse(createRes.payload) as { item: { id: string } };
      const id = created.item.id;

      const aliceToken = app.jwt.sign({
        sub: "alice@dev.local",
        role: "mentor",
      });
      const charlieToken = app.jwt.sign({
        sub: "charlie@dev.local",
        role: "student",
      });

      await app.inject({
        method: "POST",
        url: `/help-requests/${id}/responses`,
        headers: { authorization: `Bearer ${aliceToken}` },
        payload: { body: "Piste mentor react" },
      });
      await app.inject({
        method: "POST",
        url: `/help-requests/${id}/responses`,
        headers: { authorization: `Bearer ${charlieToken}` },
        payload: { body: "Piste hors certifications" },
      });
      await app.inject({
        method: "POST",
        url: `/help-requests/${id}/responses`,
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { body: "Précision du demandeur" },
      });

      const unfilteredRes = await app.inject({
        method: "GET",
        url: `/help-requests/${id}`,
      });
      expect(unfilteredRes.statusCode).toBe(200);
      const unfiltered = JSON.parse(unfilteredRes.payload) as {
        responses: Array<{ authorId: string }>;
      };
      expect(unfiltered.responses).toHaveLength(3);

      const filteredRes = await app.inject({
        method: "GET",
        url: `/help-requests/${id}?filterByCertifications=true`,
        headers: { authorization: `Bearer ${aliceToken}` },
      });
      expect(filteredRes.statusCode).toBe(200);
      const filtered = JSON.parse(filteredRes.payload) as {
        responses: Array<{ authorId: string; body: string }>;
        certificationFilter: {
          applied: boolean;
          totalCount: number;
          visibleCount: number;
        };
      };
      expect(filtered.certificationFilter).toEqual({
        applied: true,
        totalCount: 3,
        visibleCount: 2,
      });
      expect(filtered.responses).toHaveLength(2);
      const authors = filtered.responses.map((r) => r.authorId);
      expect(authors).toContain(aliceUserId);
      expect(authors).toContain(bobUserId);
      expect(authors).not.toContain(charlieUserId);
    });

    it("GET /help-requests/:id hides replies under moderation from mentors, with or without the filter", async () => {
      const bobToken = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const createRes = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { title: `Moderated reply ${randomUUID()}`, tags: ["react"] },
      });
      const { item } = JSON.parse(createRes.payload) as { item: { id: string } };
      // Alice is certified in react: only moderation can hide her second reply.
      await db.insert(responses).values([
        { helpRequestId: item.id, authorId: aliceUserId, body: "Visible reply" },
        {
          helpRequestId: item.id,
          authorId: aliceUserId,
          body: "Reply under moderation",
          flaggedForModeration: true,
        },
      ]);

      const detailAs = async (role: "mentor" | "admin", query = "") => {
        const sub = role === "mentor" ? "alice@dev.local" : "admin@dev.local";
        const token = app.jwt.sign({ sub, role });
        const res = await app.inject({
          method: "GET",
          url: `/help-requests/${item.id}${query}`,
          headers: { authorization: `Bearer ${token}` },
        });
        expect(res.statusCode).toBe(200);
        const detail = JSON.parse(res.payload) as {
          responses: Array<{ body: string }>;
          certificationFilter?: { totalCount: number; visibleCount: number };
        };
        return {
          bodies: detail.responses.map((r) => r.body).sort(),
          filter: detail.certificationFilter,
        };
      };

      expect(await detailAs("mentor")).toEqual({ bodies: ["Visible reply"] });
      // Not counted either: the page would say certifications hide it.
      expect(await detailAs("mentor", "?filterByCertifications=true")).toEqual({
        bodies: ["Visible reply"],
        filter: { applied: true, totalCount: 1, visibleCount: 1 },
      });
      expect(await detailAs("admin")).toEqual({
        bodies: ["Reply under moderation", "Visible reply"],
      });
    });

    it("GET /auth/me rejects sessions for a missing account", async () => {
      const token = app.jwt.sign({ sub: randomUUID(), role: "student" });
      const res = await app.inject({
        method: "GET",
        url: "/auth/me",
        headers: { authorization: `Bearer ${token}` },
      });
      expect(res.statusCode).toBe(401);
    });

    it("GET /auth/me returns role for mentor alice@dev.local on login", async () => {
      const loginRes = await app.inject({
        method: "POST",
        url: "/auth/login",
        payload: { email: "alice@dev.local", password: seedPassword },
      });
      expect(loginRes.statusCode).toBe(200);
      const loginBody = JSON.parse(loginRes.payload) as { role: string };
      expect(loginBody.role).toBe("mentor");

      const setCookie = loginRes.headers["set-cookie"];
      const cookieStr = Array.isArray(setCookie)
        ? setCookie.join("; ")
        : String(setCookie ?? "");
      const match = cookieStr.match(/access_token=([^;]+)/);
      expect(match).toBeTruthy();
      const token = match![1];

      const meRes = await app.inject({
        method: "GET",
        url: "/auth/me",
        headers: { authorization: `Bearer ${token}` },
      });
      expect(meRes.statusCode).toBe(200);
      const me = JSON.parse(meRes.payload) as {
        userId: string;
        role: string;
        displayName?: string;
      };
      expect(me.userId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
      expect(me.role).toBe("mentor");
      expect(me.displayName).toBe("Alice Mentor");
    });

    it("GET /mentor/feed returns 401 without token", async () => {
      const res = await app.inject({ method: "GET", url: "/mentor/feed" });
      expect(res.statusCode).toBe(401);
      const body = JSON.parse(res.payload) as { error: string };
      expect(body.error).toBe("unauthorized");
    });

    it("GET /mentor/feed returns 403 for student", async () => {
      const token = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const res = await app.inject({
        method: "GET",
        url: "/mentor/feed",
        headers: { authorization: `Bearer ${token}` },
      });
      expect(res.statusCode).toBe(403);
      const body = JSON.parse(res.payload) as { error: string };
      expect(body.error).toBe("forbidden");
    });

    it("GET /mentor/feed returns only tagged requests for mentor", async () => {
      const taggedTitle = `Mentor tagged ${Date.now()}`;
      const plainTitle = `Mentor plain ${Date.now()}`;
      const bobToken = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const bobHeaders = { authorization: `Bearer ${bobToken}` };

      await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: bobHeaders,
        payload: { title: taggedTitle, tags: ["mentor"] },
      });
      await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: bobHeaders,
        payload: { title: plainTitle },
      });

      const aliceToken = app.jwt.sign({
        sub: "alice@dev.local",
        role: "mentor",
      });
      const res = await app.inject({
        method: "GET",
        url: "/mentor/feed",
        headers: { authorization: `Bearer ${aliceToken}` },
      });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload) as {
        items: Array<{ title: string; responseCount: number }>;
      };
      expect(body.items.some((i) => i.title === taggedTitle)).toBe(true);
      expect(body.items.some((i) => i.title === plainTitle)).toBe(false);
      for (const item of body.items) {
        expect(typeof item.responseCount).toBe("number");
      }
    });

    it("GET /mentor/feed and /mentor/dashboard only queue requests that wait for help", async () => {
      const run = Date.now();
      const [subject] = await db
        .insert(subjects)
        .values({ name: `Queue ${run}`, slug: `queue-${run}` })
        .returning({ id: subjects.id });
      const [alice] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, "alice@dev.local"));
      await db
        .insert(mentorSubjects)
        .values({ userId: alice!.id, subjectId: subject!.id });

      const base = {
        authorId: "bob@dev.local",
        tags: ["mentor"],
        mentorHelpRequested: true,
        subjectId: subject!.id,
      };
      const [open] = await db
        .insert(helpRequests)
        .values([
          { ...base, title: `Open ${run}` },
          { ...base, title: `Resolved ${run}`, status: "resolved" as const },
          { ...base, title: `Deleted ${run}`, deletedAt: new Date() },
          { ...base, title: `Flagged ${run}`, flaggedForModeration: true },
        ])
        .returning({ id: helpRequests.id });
      await db.insert(responses).values({
        helpRequestId: open!.id,
        body: "Under moderation",
        authorId: "bob@dev.local",
        flaggedForModeration: true,
      });

      const headers = {
        authorization: `Bearer ${app.jwt.sign({ sub: "alice@dev.local", role: "mentor" })}`,
      };
      const feed = JSON.parse(
        (await app.inject({ method: "GET", url: "/mentor/feed", headers })).payload,
      ) as {
        items: Array<{
          title: string;
          responseCount: number;
          hasUnreadForMentor: boolean;
        }>;
      };
      const mine = feed.items.filter((i) => i.title.endsWith(` ${run}`));
      expect(mine.map((i) => i.title)).toEqual([`Open ${run}`]);
      // The hidden reply is not announced as a new one.
      expect(mine[0]).toMatchObject({ responseCount: 0, hasUnreadForMentor: false });

      const dashboard = JSON.parse(
        (await app.inject({ method: "GET", url: "/mentor/dashboard", headers })).payload,
      ) as {
        stats: { helpMentorQueueCount: number };
        helpMentorQueue: Array<{ title: string }>;
      };
      expect(
        dashboard.helpMentorQueue
          .map((i) => i.title)
          .filter((title) => title.endsWith(` ${run}`)),
      ).toEqual([`Open ${run}`]);
      if (dashboard.stats.helpMentorQueueCount < 20) {
        expect(dashboard.stats.helpMentorQueueCount).toBe(
          dashboard.helpMentorQueue.length,
        );
      }

      await db.delete(mentorSubjects).where(eq(mentorSubjects.subjectId, subject!.id));
    });

    it("GET /mentor/feed sets hasUnreadForMentor when last response is not from mentor", async () => {
      const title = `Mentor unread ${Date.now()}`;
      const bobToken = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const createRes = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { title, tags: ["mentor"] },
      });
      expect(createRes.statusCode).toBe(201);
      const created = JSON.parse(createRes.payload) as {
        item: { id: string };
      };

      await app.inject({
        method: "POST",
        url: `/help-requests/${created.item.id}/responses`,
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { body: "Réponse étudiant en attente de mentor." },
      });

      const aliceToken = app.jwt.sign({
        sub: "alice@dev.local",
        role: "mentor",
      });
      const feedRes = await app.inject({
        method: "GET",
        url: "/mentor/feed",
        headers: { authorization: `Bearer ${aliceToken}` },
      });
      expect(feedRes.statusCode).toBe(200);
      const feed = JSON.parse(feedRes.payload) as {
        items: Array<{
          id: string;
          responseCount: number;
          lastResponseAt: string | null;
          hasUnreadForMentor: boolean;
        }>;
      };
      const item = feed.items.find((i) => i.id === created.item.id);
      expect(item).toBeDefined();
      expect(item?.responseCount).toBe(1);
      expect(item?.lastResponseAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(item?.hasUnreadForMentor).toBe(true);

      await app.inject({
        method: "POST",
        url: `/help-requests/${created.item.id}/responses`,
        headers: { authorization: `Bearer ${aliceToken}` },
        payload: { body: "Réponse mentor — lu pour le dashboard." },
      });

      const feedAfterRes = await app.inject({
        method: "GET",
        url: "/mentor/feed",
        headers: { authorization: `Bearer ${aliceToken}` },
      });
      const feedAfter = JSON.parse(feedAfterRes.payload) as {
        items: Array<{ id: string; hasUnreadForMentor: boolean }>;
      };
      const itemAfter = feedAfter.items.find((i) => i.id === created.item.id);
      expect(itemAfter?.hasUnreadForMentor).toBe(false);
    });

    it("POST /help-requests with title only remains backward compatible", async () => {
      const title = `Compat title only ${Date.now()}`;
      const token = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const res = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${token}` },
        payload: { title },
      });
      expect(res.statusCode).toBe(201);
      const body = JSON.parse(res.payload) as { item: { title: string; body?: string } };
      expect(body.item.title).toBe(title);
      expect(body.item.body).toBeUndefined();
    });

    it("POST /help-requests accepts enriched body and subject", async () => {
      const subjectsRes = await app.inject({ method: "GET", url: "/subjects" });
      expect(subjectsRes.statusCode).toBe(200);
      const subjects = JSON.parse(subjectsRes.payload) as {
        items: Array<{ id: string; slug: string }>;
      };
      const react = subjects.items.find((s) => s.slug === "react");
      expect(react).toBeDefined();

      const title = `Enriched post ${Date.now()}`;
      const token = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const createRes = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${token}` },
        payload: {
          title,
          body: "Détail du problème React hooks.",
          codeSnippet: "useEffect(() => {}, [])",
          codeLanguage: "javascript",
          subjectId: react!.id,
          urgent: true,
          tags: ["react"],
        },
      });
      expect(createRes.statusCode).toBe(201);
      const created = JSON.parse(createRes.payload) as {
        item: {
          id: string;
          body?: string;
          subject?: { slug: string };
          urgent?: boolean;
        };
      };
      expect(created.item.body).toBe("Détail du problème React hooks.");
      expect(created.item.subject?.slug).toBe("react");
      expect(created.item.urgent).toBe(true);

      const detailRes = await app.inject({
        method: "GET",
        url: `/help-requests/${created.item.id}`,
      });
      expect(detailRes.statusCode).toBe(200);
      const detail = JSON.parse(detailRes.payload) as {
        item: { body?: string; responsesCount?: number };
      };
      expect(detail.item.body).toBe("Détail du problème React hooks.");
    });

    it("GET /feed filters by subject slug", async () => {
      const subjectsRes = await app.inject({ method: "GET", url: "/subjects" });
      const subjects = JSON.parse(subjectsRes.payload) as {
        items: Array<{ id: string; slug: string }>;
      };
      const rails = subjects.items.find((s) => s.slug === "rails");
      expect(rails).toBeDefined();

      const title = `Rails filter ${Date.now()}`;
      const token = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${token}` },
        payload: { title, subjectId: rails!.id },
      });

      const feedRes = await app.inject({
        method: "GET",
        url: "/feed?subject=rails",
      });
      expect(feedRes.statusCode).toBe(200);
      const feed = JSON.parse(feedRes.payload) as { items: Array<{ title: string }> };
      expect(feed.items.some((i) => i.title === title)).toBe(true);

      const otherFeed = await app.inject({
        method: "GET",
        url: "/feed?subject=javascript",
      });
      const other = JSON.parse(otherFeed.payload) as { items: Array<{ title: string }> };
      expect(other.items.some((i) => i.title === title)).toBe(false);
    });

    it("GET /subjects returns seeded catalogue", async () => {
      const res = await app.inject({ method: "GET", url: "/subjects" });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload) as { items: Array<{ slug: string }> };
      expect(body.items.some((s) => s.slug === "react")).toBe(true);
    });

    it("POST /help-requests/:id/help-mentor sets flag visible in mentor feed", async () => {
      const title = `Help mentor ${Date.now()}`;
      const token = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const createRes = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${token}` },
        payload: { title },
      });
      expect(createRes.statusCode).toBe(201);
      const created = JSON.parse(createRes.payload) as { item: { id: string } };

      const helpRes = await app.inject({
        method: "POST",
        url: `/help-requests/${created.item.id}/help-mentor`,
        headers: { authorization: `Bearer ${token}` },
      });
      expect(helpRes.statusCode).toBe(200);
      const updated = JSON.parse(helpRes.payload) as {
        item: { mentorHelpRequested?: boolean };
      };
      expect(updated.item.mentorHelpRequested).toBe(true);

      const aliceToken = app.jwt.sign({
        sub: "alice@dev.local",
        role: "mentor",
      });
      const mentorFeed = await app.inject({
        method: "GET",
        url: "/mentor/feed",
        headers: { authorization: `Bearer ${aliceToken}` },
      });
      const feed = JSON.parse(mentorFeed.payload) as {
        items: Array<{ title: string; mentorHelpRequested?: boolean }>;
      };
      expect(feed.items.some((i) => i.title === title)).toBe(true);
    });

    it("PATCH /help-requests/:id allows author to update body", async () => {
      const title = `Patch author ${Date.now()}`;
      const token = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const createRes = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${token}` },
        payload: { title, body: "Version initiale" },
      });
      const created = JSON.parse(createRes.payload) as { item: { id: string } };

      const patchRes = await app.inject({
        method: "PATCH",
        url: `/help-requests/${created.item.id}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { body: "Version corrigée" },
      });
      expect(patchRes.statusCode).toBe(200);
      const patched = JSON.parse(patchRes.payload) as { item: { body?: string } };
      expect(patched.item.body).toBe("Version corrigée");
    });

    it("PATCH /help-requests/:id returns 403 for non-author", async () => {
      const title = `Patch forbidden ${Date.now()}`;
      const bobToken = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const createRes = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { title },
      });
      const created = JSON.parse(createRes.payload) as { item: { id: string } };

      const aliceToken = app.jwt.sign({
        sub: "alice@dev.local",
        role: "mentor",
      });
      const patchRes = await app.inject({
        method: "PATCH",
        url: `/help-requests/${created.item.id}`,
        headers: { authorization: `Bearer ${aliceToken}` },
        payload: { body: "Tentative mentor" },
      });
      expect(patchRes.statusCode).toBe(403);
    });

    it("POST /help-requests/:id/likes toggles like and updates count", async () => {
      const title = `Like toggle ${Date.now()}`;
      const token = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const createRes = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${token}` },
        payload: { title },
      });
      const created = JSON.parse(createRes.payload) as { item: { id: string } };

      const likeRes = await app.inject({
        method: "POST",
        url: `/help-requests/${created.item.id}/likes`,
        headers: { authorization: `Bearer ${token}` },
      });
      expect(likeRes.statusCode).toBe(200);
      const liked = JSON.parse(likeRes.payload) as {
        liked: boolean;
        likesCount: number;
      };
      expect(liked.liked).toBe(true);
      expect(liked.likesCount).toBe(1);

      const unlikeRes = await app.inject({
        method: "POST",
        url: `/help-requests/${created.item.id}/likes`,
        headers: { authorization: `Bearer ${token}` },
      });
      const unliked = JSON.parse(unlikeRes.payload) as {
        liked: boolean;
        likesCount: number;
      };
      expect(unliked.liked).toBe(false);
      expect(unliked.likesCount).toBe(0);
    });

    it("POST /help-requests/:id/bookmarks toggles bookmark", async () => {
      const title = `Bookmark toggle ${Date.now()}`;
      const token = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const createRes = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${token}` },
        payload: { title },
      });
      const created = JSON.parse(createRes.payload) as { item: { id: string } };

      const bookmarkRes = await app.inject({
        method: "POST",
        url: `/help-requests/${created.item.id}/bookmarks`,
        headers: { authorization: `Bearer ${token}` },
      });
      expect(bookmarkRes.statusCode).toBe(200);
      const body = JSON.parse(bookmarkRes.payload) as { bookmarked: boolean };
      expect(body.bookmarked).toBe(true);

      const listRes = await app.inject({
        method: "GET",
        url: "/me/bookmarks",
        headers: { authorization: `Bearer ${token}` },
      });
      expect(listRes.statusCode).toBe(200);
      const list = JSON.parse(listRes.payload) as {
        items: Array<{ title: string }>;
      };
      expect(list.items.some((i) => i.title === title)).toBe(true);
    });

    it("GET /me/help-requests returns author posts only", async () => {
      const title = `My posts ${Date.now()}`;
      const bobToken = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { title },
      });

      const res = await app.inject({
        method: "GET",
        url: "/me/help-requests",
        headers: { authorization: `Bearer ${bobToken}` },
      });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload) as { items: Array<{ title: string }> };
      expect(body.items.some((i) => i.title === title)).toBe(true);
    });

    it("GET /me/badges counts only the author's answered help requests", async () => {
      const email = `badges-${randomUUID()}@dev.local`;
      const [author] = await db
        .insert(users)
        .values({ email, passwordHash: null, role: "student", fullName: "Badges" })
        .returning({ id: users.id });
      await db.insert(helpRequests).values([
        { title: "answered", authorId: author!.id, responsesCount: 2 },
        { title: "answered too", authorId: author!.id, responsesCount: 1 },
        // An address is no proof of who wrote the row.
        { title: "signed with an address", authorId: email, responsesCount: 1 },
        { title: "unanswered", authorId: author!.id, responsesCount: 0 },
      ]);

      const token = app.jwt.sign({ sub: email, role: "student" });
      const res = await app.inject({
        method: "GET",
        url: "/me/badges",
        headers: { authorization: `Bearer ${token}` },
      });
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.payload)).toEqual({
        unreadMessages: 0,
        answeredHelpRequests: 2,
        projectInvitations: 0,
        projectApplications: 0,
        projectAnswers: 0,
        missionApplications: 0,
        missionDeliverables: 0,
        missionAnswers: 0,
        missionAlerts: 0,
        missionInvitations: 0,
        messageRequests: 0,
        connectionRequests: 0,
        connectionAnswers: 0,
      });

      const anonymous = await app.inject({ method: "GET", url: "/me/badges" });
      expect(anonymous.statusCode).toBe(401);
    });

    it("PATCH and DELETE /help-requests/:id/responses/:responseId work for author", async () => {
      const title = `Response crud ${Date.now()}`;
      const token = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const createRes = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${token}` },
        payload: { title },
      });
      const created = JSON.parse(createRes.payload) as { item: { id: string } };

      const responseRes = await app.inject({
        method: "POST",
        url: `/help-requests/${created.item.id}/responses`,
        headers: { authorization: `Bearer ${token}` },
        payload: { body: "Première version" },
      });
      const response = JSON.parse(responseRes.payload) as {
        item: { id: string };
      };

      const patchRes = await app.inject({
        method: "PATCH",
        url: `/help-requests/${created.item.id}/responses/${response.item.id}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { body: "Version corrigée" },
      });
      expect(patchRes.statusCode).toBe(200);
      const patched = JSON.parse(patchRes.payload) as { item: { body: string } };
      expect(patched.item.body).toBe("Version corrigée");

      const deleteRes = await app.inject({
        method: "DELETE",
        url: `/help-requests/${created.item.id}/responses/${response.item.id}`,
        headers: { authorization: `Bearer ${token}` },
      });
      expect(deleteRes.statusCode).toBe(204);

      const detailRes = await app.inject({
        method: "GET",
        url: `/help-requests/${created.item.id}`,
      });
      const detail = JSON.parse(detailRes.payload) as {
        item: { responsesCount?: number };
        responses?: unknown[];
      };
      expect(detail.responses?.length ?? 0).toBe(0);
      expect(detail.item.responsesCount ?? 0).toBe(0);
    });

    it("POST /auth/register creates user and returns JWT", async () => {
      const email = `newuser-${Date.now()}@dev.local`;
      const res = await app.inject({
        method: "POST",
        url: "/auth/register",
        payload: {
          email,
          password: "secure-pass-1",
          fullName: "Nouveau Membre",
          acceptCgu: true,
        },
      });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload) as {
        ok: boolean;
        userId: string;
        role: string;
      };
      expect(body.ok).toBe(true);
      expect(body.role).toBe("student");
      expect(body.userId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
      const setCookie = res.headers["set-cookie"];
      const cookieStr = Array.isArray(setCookie)
        ? setCookie.join("; ")
        : String(setCookie ?? "");
      expect(cookieStr).toContain("access_token=");
    });

    it("POST /auth/register returns 409 for duplicate email", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/auth/register",
        payload: {
          email: "bob@dev.local",
          password: "secure-pass-2",
          fullName: "Bob Duplicate",
          acceptCgu: true,
        },
      });
      expect(res.statusCode).toBe(409);
      const body = JSON.parse(res.payload) as { error: string };
      expect(body.error).toBe("email_taken");
    });

    it("POST /auth/logout clears access_token cookie", async () => {
      const loginRes = await app.inject({
        method: "POST",
        url: "/auth/login",
        payload: { email: "bob@dev.local", password: seedPassword },
      });
      expect(loginRes.statusCode).toBe(200);
      const logoutRes = await app.inject({
        method: "POST",
        url: "/auth/logout",
      });
      expect(logoutRes.statusCode).toBe(200);
      const setCookie = logoutRes.headers["set-cookie"];
      const cookieStr = Array.isArray(setCookie)
        ? setCookie.join("; ")
        : String(setCookie ?? "");
      expect(cookieStr.toLowerCase()).toMatch(/access_token=;/);
    });

    it("PATCH /users/me updates profile fields", async () => {
      const token = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const res = await app.inject({
        method: "PATCH",
        url: "/users/me",
        headers: { authorization: `Bearer ${token}` },
        payload: {
          bio: "Étudiant THP",
          headline: "Apprend Rails",
        },
      });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload) as {
        item: { bio?: string; headline?: string; email: string };
      };
      expect(body.item.bio).toBe("Étudiant THP");
      expect(body.item.headline).toBe("Apprend Rails");
      expect(body.item.email).toBe("bob@dev.local");
    });

    it("POST /legal/accept sets cguAcceptedAt", async () => {
      const token = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const res = await app.inject({
        method: "POST",
        url: "/legal/accept",
        headers: { authorization: `Bearer ${token}` },
      });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload) as {
        ok: boolean;
        cguAcceptedAt: string;
      };
      expect(body.ok).toBe(true);
      expect(body.cguAcceptedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

      const meRes = await app.inject({
        method: "GET",
        url: "/auth/me",
        headers: { authorization: `Bearer ${token}` },
      });
      const me = JSON.parse(meRes.payload) as { cguAcceptedAt?: string };
      expect(me.cguAcceptedAt).toBe(body.cguAcceptedAt);
    });

    it("GET /users/:id returns public profile and paginated posts", async () => {
      // Fresh author per run: shared seed users (bob) accumulate posts across
      // runs and parallel test files, which made the first-page check flaky.
      const run = randomUUID().slice(0, 8);
      const email = `public-profile-${run}@test.local`;
      const fullName = `Profile Author ${run}`;
      await seedUsers(db, [
        { email, role: "student", password: seedPassword, fullName },
      ]);
      const authorRows = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      const authorId = authorRows[0]?.id;
      expect(authorId).toBeDefined();

      const title = `Public profile ${run}`;
      const token = app.jwt.sign({ sub: authorId!, role: "student" });
      const createRes = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${token}` },
        payload: { title },
      });
      expect(createRes.statusCode).toBe(201);
      const created = JSON.parse(createRes.payload) as {
        item: { id: string; title: string };
      };
      expect(created.item.title).toBe(title);

      const res = await app.inject({
        method: "GET",
        url: `/users/${authorId}?tab=posts&limit=10`,
      });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload) as {
        profile: { displayName: string; stats: { postsCount: number } };
        tab: string;
        items: Array<{ id: string; title: string }>;
        pagination: { total: number };
      };
      expect(body.tab).toBe("posts");
      expect(body.profile.displayName).toBe(fullName);
      expect(body.profile.stats.postsCount).toBe(1);
      expect(body.items.map((i) => i.id)).toEqual([created.item.id]);
      expect(body.pagination.total).toBe(1);
    });

    it("POST /resources as student creates pending resource hidden from public index", async () => {
      const reactRows = await db
        .select({ id: subjects.id })
        .from(subjects)
        .where(eq(subjects.slug, "react"))
        .limit(1);
      const subjectId = reactRows[0]?.id;
      expect(subjectId).toBeDefined();

      const token = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const title = `Pending resource ${Date.now()}`;
      const createRes = await app.inject({
        method: "POST",
        url: "/resources",
        headers: { authorization: `Bearer ${token}` },
        payload: {
          title,
          body: "Contenu en attente de validation.",
          subjectId,
          tags: ["react"],
        },
      });
      expect(createRes.statusCode).toBe(201);
      const created = JSON.parse(createRes.payload) as {
        item: { id: string; status: string };
      };
      expect(created.item.status).toBe("pending");

      const listRes = await app.inject({ method: "GET", url: "/resources" });
      const list = JSON.parse(listRes.payload) as {
        items: Array<{ id: string; title: string }>;
      };
      expect(list.items.some((i) => i.id === created.item.id)).toBe(false);
    });

    it("POST /resources as mentor creates published resource visible in GET /resources", async () => {
      const reactRows = await db
        .select({ id: subjects.id })
        .from(subjects)
        .where(eq(subjects.slug, "react"))
        .limit(1);
      const subjectId = reactRows[0]?.id;
      expect(subjectId).toBeDefined();

      const token = app.jwt.sign({ sub: "alice@dev.local", role: "mentor" });
      const title = `Published resource ${Date.now()}`;
      const createRes = await app.inject({
        method: "POST",
        url: "/resources",
        headers: { authorization: `Bearer ${token}` },
        payload: {
          title,
          body: "Ressource mentor publiée directement.",
          subjectId,
        },
      });
      expect(createRes.statusCode).toBe(201);
      const created = JSON.parse(createRes.payload) as {
        item: { id: string; status: string };
      };
      expect(created.item.status).toBe("published");

      const listRes = await app.inject({
        method: "GET",
        url: `/resources?q=${encodeURIComponent(title)}`,
      });
      const list = JSON.parse(listRes.payload) as {
        items: Array<{ id: string; title: string }>;
      };
      expect(list.items.some((i) => i.id === created.item.id)).toBe(true);
    });

    it("POST /subject-requests creates pending request", async () => {
      const token = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const res = await app.inject({
        method: "POST",
        url: "/subject-requests",
        headers: { authorization: `Bearer ${token}` },
        payload: {
          name: "Philosophie",
          description: "Matière utile pour la culture générale.",
        },
      });
      expect(res.statusCode).toBe(201);
      const body = JSON.parse(res.payload) as {
        item: { name: string; status: string };
      };
      expect(body.item.name).toBe("Philosophie");
      expect(body.item.status).toBe("pending");
    });

    it("GET /mentor/dashboard and approve pending resource", async () => {
      const reactRows = await db
        .select({ id: subjects.id })
        .from(subjects)
        .where(eq(subjects.slug, "react"))
        .limit(1);
      const subjectId = reactRows[0]?.id;
      expect(subjectId).toBeDefined();

      const bobToken = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const title = `Approve me ${Date.now()}`;
      const createRes = await app.inject({
        method: "POST",
        url: "/resources",
        headers: { authorization: `Bearer ${bobToken}` },
        payload: {
          title,
          body: "À approuver par Alice.",
          subjectId,
        },
      });
      const created = JSON.parse(createRes.payload) as { item: { id: string } };

      const aliceToken = app.jwt.sign({
        sub: "alice@dev.local",
        role: "mentor",
      });
      const dashRes = await app.inject({
        method: "GET",
        url: "/mentor/dashboard",
        headers: { authorization: `Bearer ${aliceToken}` },
      });
      expect(dashRes.statusCode).toBe(200);
      const dash = JSON.parse(dashRes.payload) as {
        stats: { pendingResourcesCount: number };
        pendingResources: Array<{ id: string; title: string }>;
      };
      expect(dash.stats.pendingResourcesCount).toBeGreaterThanOrEqual(1);
      // The queue lists the 20 oldest pending resources. On a database that kept
      // older pending rows from earlier runs, the new one is past the cut-off.
      if (dash.stats.pendingResourcesCount <= dash.pendingResources.length) {
        expect(
          dash.pendingResources.some((r) => r.id === created.item.id),
        ).toBe(true);
      }

      const approveRes = await app.inject({
        method: "POST",
        url: `/mentor/resources/${created.item.id}/approve`,
        headers: { authorization: `Bearer ${aliceToken}` },
      });
      expect(approveRes.statusCode).toBe(200);
      const approved = JSON.parse(approveRes.payload) as {
        item: { status: string };
      };
      expect(approved.item.status).toBe("published");
      // Resource votes on-chain are off by default (ADR 0011 §2b): no terms queued.
      const termsEvents = await db
        .select({ id: outboxEvents.id })
        .from(outboxEvents)
        .where(
          and(
            eq(outboxEvents.eventType, "resource.published"),
            eq(outboxEvents.aggregateId, created.item.id),
          ),
        );
      expect(termsEvents).toHaveLength(0);

      const listRes = await app.inject({
        method: "GET",
        url: `/resources?q=${encodeURIComponent(title)}`,
      });
      const list = JSON.parse(listRes.payload) as {
        items: Array<{ id: string }>;
      };
      expect(list.items.some((i) => i.id === created.item.id)).toBe(true);
    });

    it("GET /mentor/dashboard returns 403 for student", async () => {
      const token = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const res = await app.inject({
        method: "GET",
        url: "/mentor/dashboard",
        headers: { authorization: `Bearer ${token}` },
      });
      expect(res.statusCode).toBe(403);
    });

    it("POST /conversations creates direct thread and POST message returns chat JSON", async () => {
      const bobRows = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, "bob@dev.local"))
        .limit(1);
      // Fresh recipient: a direct thread is unique per pair and the DB outlives a test run locally.
      const aliceEmail = `conv-recipient-${randomUUID()}@dev.local`;
      const aliceRows = await db
        .insert(users)
        .values({
          email: aliceEmail,
          passwordHash: null,
          role: "mentor",
          fullName: "Conv Recipient",
        })
        .returning({ id: users.id });
      const bobId = bobRows[0]?.id;
      const aliceId = aliceRows[0]?.id;
      expect(bobId).toBeDefined();
      expect(aliceId).toBeDefined();

      const bobToken = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const createConvRes = await app.inject({
        method: "POST",
        url: "/conversations",
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { recipientId: aliceId },
      });
      expect(createConvRes.statusCode).toBe(201);
      const conv = JSON.parse(createConvRes.payload) as {
        item: { id: string; otherParticipant: { id: string; displayName: string } };
      };
      expect(conv.item.otherParticipant.id).toBe(aliceId);
      await openConversation(db, conv.item.id);

      const msgRes = await app.inject({
        method: "POST",
        url: `/conversations/${conv.item.id}/messages`,
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { body: "Salut Alice !" },
      });
      expect(msgRes.statusCode).toBe(201);
      const msg = JSON.parse(msgRes.payload) as {
        item: {
          body: string;
          userId: string;
          userName: string;
          type: string;
        };
      };
      expect(msg.item.body).toBe("Salut Alice !");
      expect(msg.item.kind).toBe("text");
      expect(msg.item.userId).toBe(bobId);
      expect(msg.item.type).toBe("message");
      expect(msg.item.userName.length).toBeGreaterThan(0);

      const aliceToken = app.jwt.sign({
        sub: aliceEmail,
        role: "mentor",
      });
      const inboxRes = await app.inject({
        method: "GET",
        url: "/conversations",
        headers: { authorization: `Bearer ${aliceToken}` },
      });
      expect(inboxRes.statusCode).toBe(200);
      const inbox = JSON.parse(inboxRes.payload) as {
        items: Array<{
          id: string;
          unreadCount: number;
          lastMessage?: { body: string };
          otherParticipant: { id: string };
        }>;
      };
      const thread = inbox.items.find((i) => i.id === conv.item.id);
      expect(thread).toBeDefined();
      expect(thread?.unreadCount).toBe(1);
      expect(thread?.lastMessage?.body).toBe("Salut Alice !");
      expect(thread?.otherParticipant.id).toBe(bobId);

      // The sender's own message is never unread for them.
      const bobInboxRes = await app.inject({
        method: "GET",
        url: "/conversations",
        headers: { authorization: `Bearer ${bobToken}` },
      });
      const bobInbox = JSON.parse(bobInboxRes.payload) as {
        items: Array<{ id: string; unreadCount: number; otherParticipant: { id: string } }>;
      };
      const bobThread = bobInbox.items.find((i) => i.id === conv.item.id);
      expect(bobThread?.unreadCount).toBe(0);
      expect(bobThread?.otherParticipant.id).toBe(aliceId);

      // Fresh recipient: the badges count exactly this thread's message.
      const badgesRes = await app.inject({
        method: "GET",
        url: "/me/badges",
        headers: { authorization: `Bearer ${aliceToken}` },
      });
      expect(badgesRes.statusCode).toBe(200);
      expect(JSON.parse(badgesRes.payload)).toEqual({
        unreadMessages: 1,
        answeredHelpRequests: 0,
        projectInvitations: 0,
        projectApplications: 0,
        projectAnswers: 0,
        missionApplications: 0,
        missionDeliverables: 0,
        missionAnswers: 0,
        missionAlerts: 0,
        missionInvitations: 0,
        messageRequests: 0,
        connectionRequests: 0,
        connectionAnswers: 0,
      });

      const readRes = await app.inject({
        method: "PATCH",
        url: `/conversations/${conv.item.id}/read`,
        headers: { authorization: `Bearer ${aliceToken}` },
      });
      expect(readRes.statusCode).toBe(200);
      const readBody = JSON.parse(readRes.payload) as { ok: boolean; lastReadAt: string };
      expect(readBody.ok).toBe(true);
      expect(readBody.lastReadAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

      const wsTokenRes = await app.inject({
        method: "GET",
        url: `/conversations/${conv.item.id}/ws-token`,
        headers: { authorization: `Bearer ${bobToken}` },
      });
      expect(wsTokenRes.statusCode).toBe(200);
      const wsToken = JSON.parse(wsTokenRes.payload) as {
        token: string;
        expiresIn: number;
      };
      expect(wsToken.token.length).toBeGreaterThan(10);
      expect(wsToken.expiresIn).toBe(60);

      const inboxAfterRead = await app.inject({
        method: "GET",
        url: "/conversations",
        headers: { authorization: `Bearer ${aliceToken}` },
      });
      const inbox2 = JSON.parse(inboxAfterRead.payload) as {
        items: Array<{ id: string; unreadCount: number }>;
      };
      const threadAfter = inbox2.items.find((i) => i.id === conv.item.id);
      expect(threadAfter?.unreadCount).toBe(0);

      const badgesAfterRead = await app.inject({
        method: "GET",
        url: "/me/badges",
        headers: { authorization: `Bearer ${aliceToken}` },
      });
      expect(JSON.parse(badgesAfterRead.payload)).toEqual({
        unreadMessages: 0,
        answeredHelpRequests: 0,
        projectInvitations: 0,
        projectApplications: 0,
        projectAnswers: 0,
        missionApplications: 0,
        missionDeliverables: 0,
        missionAnswers: 0,
        missionAlerts: 0,
        missionInvitations: 0,
        messageRequests: 0,
        connectionRequests: 0,
        connectionAnswers: 0,
      });

      const historyRes = await app.inject({
        method: "GET",
        url: `/conversations/${conv.item.id}/messages`,
        headers: { authorization: `Bearer ${aliceToken}` },
      });
      expect(historyRes.statusCode).toBe(200);
      const history = JSON.parse(historyRes.payload) as {
        items: Array<{ body: string }>;
        pagination: { total: number };
      };
      expect(history.pagination.total).toBeGreaterThanOrEqual(1);
      expect(history.items.some((m) => m.body === "Salut Alice !")).toBe(true);
    });

    it("POST /conversations/:id/messages accepts multipart audio and video", async () => {
      const previousStorageDir = process.env.MESSAGE_MEDIA_STORAGE_DIR;
      process.env.MESSAGE_MEDIA_STORAGE_DIR = path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        "..",
        "data",
        "uploads",
        "messages-test",
      );

      try {
        const bobRows = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, "bob@dev.local"))
          .limit(1);
        const aliceRows = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, "alice@dev.local"))
          .limit(1);
        const bobId = bobRows[0]?.id;
        const aliceId = aliceRows[0]?.id;
        expect(bobId).toBeDefined();
        expect(aliceId).toBeDefined();

        const bobToken = app.jwt.sign({
          sub: "bob@dev.local",
          role: "student",
        });
        const createConvRes = await app.inject({
          method: "POST",
          url: "/conversations",
          headers: { authorization: `Bearer ${bobToken}` },
          payload: { recipientId: aliceId },
        });
        expect([200, 201]).toContain(createConvRes.statusCode);
        const conv = JSON.parse(createConvRes.payload) as {
          item: { id: string };
        };
        await openConversation(db, conv.item.id);

        const audioPayload = buildMultipartMessagePayload(
          {
            kind: "audio",
            durationMs: "4200",
            source: "microphone",
            body: "Note vocale",
          },
          {
            filename: "voice.webm",
            contentType: "audio/webm",
            buffer: mockWebmBuffer(),
          },
        );
        const audioRes = await app.inject({
          method: "POST",
          url: `/conversations/${conv.item.id}/messages`,
          headers: {
            authorization: `Bearer ${bobToken}`,
            "content-type": audioPayload.contentType,
          },
          payload: audioPayload.payload,
        });
        expect(audioRes.statusCode).toBe(201);
        const audioMsg = JSON.parse(audioRes.payload) as {
          item: {
            kind: string;
            body?: string;
            attachment?: {
              url: string;
              mimeType: string;
              sizeBytes: number;
              durationMs: number;
              source: string;
            };
          };
        };
        expect(audioMsg.item.kind).toBe("audio");
        expect(audioMsg.item.body).toBe("Note vocale");
        expect(audioMsg.item.attachment?.mimeType).toBe("audio/webm");
        expect(audioMsg.item.attachment?.durationMs).toBe(4200);
        expect(audioMsg.item.attachment?.source).toBe("microphone");
        expect(audioMsg.item.attachment?.url).toContain("/uploads/messages/");

        const videoPayload = buildMultipartMessagePayload(
          {
            kind: "video",
            durationMs: "9000",
            source: "camera",
          },
          {
            filename: "clip.webm",
            contentType: "video/webm",
            buffer: mockWebmBuffer(),
          },
        );
        const videoRes = await app.inject({
          method: "POST",
          url: `/conversations/${conv.item.id}/messages`,
          headers: {
            authorization: `Bearer ${bobToken}`,
            "content-type": videoPayload.contentType,
          },
          payload: videoPayload.payload,
        });
        expect(videoRes.statusCode).toBe(201);
        const videoMsg = JSON.parse(videoRes.payload) as {
          item: { kind: string; attachment?: { mimeType: string } };
        };
        expect(videoMsg.item.kind).toBe("video");
        expect(videoMsg.item.attachment?.mimeType).toBe("video/webm");

        const aliceToken = app.jwt.sign({
          sub: "alice@dev.local",
          role: "mentor",
        });
        const historyRes = await app.inject({
          method: "GET",
          url: `/conversations/${conv.item.id}/messages`,
          headers: { authorization: `Bearer ${aliceToken}` },
        });
        expect(historyRes.statusCode).toBe(200);
        const history = JSON.parse(historyRes.payload) as {
          items: Array<{ kind: string; attachment?: { mimeType: string } }>;
        };
        expect(history.items.some((m) => m.kind === "audio")).toBe(true);
        expect(history.items.some((m) => m.kind === "video")).toBe(true);
      } finally {
        if (previousStorageDir === undefined) {
          delete process.env.MESSAGE_MEDIA_STORAGE_DIR;
        } else {
          process.env.MESSAGE_MEDIA_STORAGE_DIR = previousStorageDir;
        }
      }
    });

    it("POST /conversations/:id/messages rejects oversize and invalid media uploads", async () => {
      const previousStorageDir = process.env.MESSAGE_MEDIA_STORAGE_DIR;
      process.env.MESSAGE_MEDIA_STORAGE_DIR = path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        "..",
        "data",
        "uploads",
        "messages-test-reject",
      );

      try {
        const aliceRows = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, "alice@dev.local"))
          .limit(1);
        const aliceId = aliceRows[0]?.id;
        expect(aliceId).toBeDefined();

        const bobToken = app.jwt.sign({
          sub: "bob@dev.local",
          role: "student",
        });
        const createConvRes = await app.inject({
          method: "POST",
          url: "/conversations",
          headers: { authorization: `Bearer ${bobToken}` },
          payload: { recipientId: aliceId },
        });
        const conv = JSON.parse(createConvRes.payload) as {
          item: { id: string };
        };
        await openConversation(db, conv.item.id);

        const oversizePayload = buildMultipartMessagePayload(
          {
            kind: "audio",
            durationMs: "1000",
            source: "microphone",
          },
          {
            filename: "big.webm",
            contentType: "audio/webm",
            buffer: mockWebmBuffer(MESSAGE_AUDIO_MAX_BYTES),
          },
        );
        const oversizeRes = await app.inject({
          method: "POST",
          url: `/conversations/${conv.item.id}/messages`,
          headers: {
            authorization: `Bearer ${bobToken}`,
            "content-type": oversizePayload.contentType,
          },
          payload: oversizePayload.payload,
        });
        expect(oversizeRes.statusCode).toBe(400);
        expect(JSON.parse(oversizeRes.payload)).toEqual({
          error: "file_too_large",
        });

        const badMimePayload = buildMultipartMessagePayload(
          {
            kind: "audio",
            durationMs: "1000",
            source: "microphone",
          },
          {
            filename: "fake.webm",
            contentType: "audio/webm",
            buffer: Buffer.from("definitely-not-webm"),
          },
        );
        const badMimeRes = await app.inject({
          method: "POST",
          url: `/conversations/${conv.item.id}/messages`,
          headers: {
            authorization: `Bearer ${bobToken}`,
            "content-type": badMimePayload.contentType,
          },
          payload: badMimePayload.payload,
        });
        expect(badMimeRes.statusCode).toBe(400);
        expect(JSON.parse(badMimeRes.payload)).toEqual({
          error: "invalid_file_type",
        });

        const badSourcePayload = buildMultipartMessagePayload(
          {
            kind: "audio",
            durationMs: "1000",
            source: "camera",
          },
          {
            filename: "voice.webm",
            contentType: "audio/webm",
            buffer: mockWebmBuffer(),
          },
        );
        const badSourceRes = await app.inject({
          method: "POST",
          url: `/conversations/${conv.item.id}/messages`,
          headers: {
            authorization: `Bearer ${bobToken}`,
            "content-type": badSourcePayload.contentType,
          },
          payload: badSourcePayload.payload,
        });
        expect(badSourceRes.statusCode).toBe(400);
        expect(JSON.parse(badSourceRes.payload)).toEqual({
          error: "invalid_media_source",
        });
      } finally {
        if (previousStorageDir === undefined) {
          delete process.env.MESSAGE_MEDIA_STORAGE_DIR;
        } else {
          process.env.MESSAGE_MEDIA_STORAGE_DIR = previousStorageDir;
        }
      }
    });

    it("POST /conversations returns 200 when direct thread already exists", async () => {
      const aliceRows = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, "alice@dev.local"))
        .limit(1);
      const aliceId = aliceRows[0]?.id;
      expect(aliceId).toBeDefined();

      const bobToken = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      await app.inject({
        method: "POST",
        url: "/conversations",
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { recipientId: aliceId },
      });
      const secondRes = await app.inject({
        method: "POST",
        url: "/conversations",
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { recipientId: aliceId },
      });
      expect(secondRes.statusCode).toBe(200);
    });

    it("GET /conversations/:id/messages returns 403 when user is not a participant", async () => {
      const bobToken = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const res = await app.inject({
        method: "GET",
        url: "/conversations/00000000-0000-4000-8000-000000000001/messages",
        headers: { authorization: `Bearer ${bobToken}` },
      });
      expect(res.statusCode).toBe(403);
    });

    it("flags profane help-request and hides it from GET /feed until admin approves", async () => {
      const bobToken = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const adminToken = app.jwt.sign({
        sub: "admin@dev.local",
        role: "admin",
      });
      const title = `Flagged post ${Date.now()}`;
      const createRes = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { title, body: "what the fuck is going on" },
      });
      expect(createRes.statusCode).toBe(201);
      const created = JSON.parse(createRes.payload) as {
        item: { id: string; flaggedForModeration?: boolean };
      };
      expect(created.item.flaggedForModeration).toBe(true);

      const feedRes = await app.inject({ method: "GET", url: "/feed" });
      const feed = JSON.parse(feedRes.payload) as {
        items: Array<{ id: string }>;
      };
      expect(feed.items.some((i) => i.id === created.item.id)).toBe(false);

      const modRes = await app.inject({
        method: "GET",
        url: "/admin/moderation",
        headers: { authorization: `Bearer ${adminToken}` },
      });
      expect(modRes.statusCode).toBe(200);
      const mod = JSON.parse(modRes.payload) as {
        flaggedHelpRequests: Array<{ id: string }>;
      };
      expect(
        mod.flaggedHelpRequests.some((i) => i.id === created.item.id),
      ).toBe(true);

      const approveRes = await app.inject({
        method: "POST",
        url: `/admin/moderation/help-requests/${created.item.id}/approve`,
        headers: { authorization: `Bearer ${adminToken}` },
      });
      expect(approveRes.statusCode).toBe(200);

      const feedAfter = await app.inject({ method: "GET", url: "/feed" });
      const feed2 = JSON.parse(feedAfter.payload) as {
        items: Array<{ id: string }>;
      };
      expect(feed2.items.some((i) => i.id === created.item.id)).toBe(true);
    });

    it("does not flag help-request when agent clears regex false positive", async () => {
      const modApp = await buildApp({
        pool,
        evaluateModeration: async () => false,
      });
      try {
        const bobToken = modApp.jwt.sign({
          sub: "bob@dev.local",
          role: "student",
        });
        const title = `Cleared moderation ${Date.now()}`;
        const createRes = await modApp.inject({
          method: "POST",
          url: "/help-requests",
          headers: { authorization: `Bearer ${bobToken}` },
          payload: { title, body: "what the fuck is going on" },
        });
        expect(createRes.statusCode).toBe(201);
        const created = JSON.parse(createRes.payload) as {
          item: { id: string; flaggedForModeration?: boolean };
        };
        expect(created.item.flaggedForModeration ?? false).toBe(false);

        const feedRes = await modApp.inject({ method: "GET", url: "/feed" });
        const feed = JSON.parse(feedRes.payload) as {
          items: Array<{ id: string }>;
        };
        expect(feed.items.some((i) => i.id === created.item.id)).toBe(true);
      } finally {
        await modApp.close();
      }
    });

    it("GET /admin/dashboard returns 403 for student and 200 for admin", async () => {
      const bobToken = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const forbidden = await app.inject({
        method: "GET",
        url: "/admin/dashboard",
        headers: { authorization: `Bearer ${bobToken}` },
      });
      expect(forbidden.statusCode).toBe(403);

      const adminToken = app.jwt.sign({
        sub: "admin@dev.local",
        role: "admin",
      });
      const ok = await app.inject({
        method: "GET",
        url: "/admin/dashboard",
        headers: { authorization: `Bearer ${adminToken}` },
      });
      expect(ok.statusCode).toBe(200);
      const body = JSON.parse(ok.payload) as {
        stats: { totalUsers: number; flaggedCount: number };
      };
      expect(body.stats.totalUsers).toBeGreaterThanOrEqual(3);
      expect(typeof body.stats.flaggedCount).toBe("number");
    });

    it("POST /admin/denylist-patterns and PATCH subject-request status", async () => {
      const adminToken = app.jwt.sign({
        sub: "admin@dev.local",
        role: "admin",
      });
      const patternRes = await app.inject({
        method: "POST",
        url: "/admin/denylist-patterns",
        headers: { authorization: `Bearer ${adminToken}` },
        payload: { label: "spam-test", pattern: "spammity", active: true },
      });
      expect(patternRes.statusCode).toBe(201);

      const bobToken = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const srRes = await app.inject({
        method: "POST",
        url: "/subject-requests",
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { name: `Admin SR ${Date.now()}` },
      });
      const sr = JSON.parse(srRes.payload) as { item: { id: string } };

      const patchRes = await app.inject({
        method: "PATCH",
        url: `/admin/subject-requests/${sr.item.id}`,
        headers: { authorization: `Bearer ${adminToken}` },
        payload: { status: "approved" },
      });
      expect(patchRes.statusCode).toBe(200);
      const patched = JSON.parse(patchRes.payload) as {
        item: { status: string };
      };
      expect(patched.item.status).toBe("approved");
    });

    it("DELETE /help-requests/:id soft-deletes for author and hides from feed", async () => {
      const bobToken = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const title = `Soft delete ${Date.now()}`;
      const createRes = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { title },
      });
      expect(createRes.statusCode).toBe(201);
      const created = JSON.parse(createRes.payload) as { item: { id: string } };

      const delRes = await app.inject({
        method: "DELETE",
        url: `/help-requests/${created.item.id}`,
        headers: { authorization: `Bearer ${bobToken}` },
      });
      expect(delRes.statusCode).toBe(204);

      const feedRes = await app.inject({ method: "GET", url: "/feed" });
      const feed = JSON.parse(feedRes.payload) as {
        items: Array<{ id: string }>;
      };
      expect(feed.items.some((i) => i.id === created.item.id)).toBe(false);

      const detailRes = await app.inject({
        method: "GET",
        url: `/help-requests/${created.item.id}`,
        headers: { authorization: `Bearer ${bobToken}` },
      });
      expect(detailRes.statusCode).toBe(200);
      const detail = JSON.parse(detailRes.payload) as {
        item: { deletedAt?: string };
      };
      expect(detail.item.deletedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

      const publicRes = await app.inject({
        method: "GET",
        url: `/help-requests/${created.item.id}`,
      });
      expect(publicRes.statusCode).toBe(404);
    });

    it("DELETE /help-requests/:id returns 403 for non-author", async () => {
      const bobToken = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const aliceToken = app.jwt.sign({
        sub: "alice@dev.local",
        role: "mentor",
      });
      const title = `No delete ${Date.now()}`;
      const createRes = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { title },
      });
      const created = JSON.parse(createRes.payload) as { item: { id: string } };

      const delRes = await app.inject({
        method: "DELETE",
        url: `/help-requests/${created.item.id}`,
        headers: { authorization: `Bearer ${aliceToken}` },
      });
      expect(delRes.statusCode).toBe(403);
    });

    it("POST /mentor/resources/:id/reject sets status rejected", async () => {
      const reactRows = await db
        .select({ id: subjects.id })
        .from(subjects)
        .where(eq(subjects.slug, "react"))
        .limit(1);
      const subjectId = reactRows[0]?.id;
      expect(subjectId).toBeDefined();

      const bobToken = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const title = `Reject me ${Date.now()}`;
      const createRes = await app.inject({
        method: "POST",
        url: "/resources",
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { title, body: "À rejeter.", subjectId },
      });
      const created = JSON.parse(createRes.payload) as { item: { id: string } };

      const aliceToken = app.jwt.sign({
        sub: "alice@dev.local",
        role: "mentor",
      });
      const rejectRes = await app.inject({
        method: "POST",
        url: `/mentor/resources/${created.item.id}/reject`,
        headers: { authorization: `Bearer ${aliceToken}` },
      });
      expect(rejectRes.statusCode).toBe(200);
      const rejected = JSON.parse(rejectRes.payload) as {
        item: { status: string };
      };
      expect(rejected.item.status).toBe("rejected");

      const dashRes = await app.inject({
        method: "GET",
        url: "/mentor/dashboard",
        headers: { authorization: `Bearer ${aliceToken}` },
      });
      const dash = JSON.parse(dashRes.payload) as {
        pendingResources: Array<{ id: string }>;
      };
      expect(
        dash.pendingResources.some((r) => r.id === created.item.id),
      ).toBe(false);
    });

    it("POST /help-requests/suggest-tags returns tag suggestions", async () => {
      const token = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const res = await app.inject({
        method: "POST",
        url: "/help-requests/suggest-tags",
        headers: { authorization: `Bearer ${token}` },
        payload: {
          title: "React useEffect infinite loop",
          body: "mon composant rerender sans fin",
        },
      });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload) as { tags: string[] };
      expect(Array.isArray(body.tags)).toBe(true);
      expect(body.tags.length).toBeGreaterThan(0);
    });

    it("PATCH resolved enqueues summary outbox and worker fills aiSummary", async () => {
      const bobToken = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const title = `Resolve me ${Date.now()}`;
      const createRes = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { title, body: "J'ai un bug TypeScript" },
      });
      const created = JSON.parse(createRes.payload) as { item: { id: string } };

      await app.inject({
        method: "POST",
        url: `/help-requests/${created.item.id}/responses`,
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { body: "Vérifie tes types génériques." },
      });

      const patchRes = await app.inject({
        method: "PATCH",
        url: `/help-requests/${created.item.id}`,
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { status: "resolved" },
      });
      expect(patchRes.statusCode).toBe(200);

      const outboxRows = await db
        .select()
        .from(outboxEvents)
        .where(eq(outboxEvents.aggregateId, created.item.id));
      expect(
        outboxRows.some(
          (e) => e.eventType === HELP_REQUEST_SUMMARY_REQUESTED,
        ),
      ).toBe(true);

      await processPendingSummaryEvents(db, {
        generateSummary: async () => ({
          summary: "Problème : bug TS. Solution : typer correctement.",
        }),
      });

      const detailRes = await app.inject({
        method: "GET",
        url: `/help-requests/${created.item.id}`,
        headers: { authorization: `Bearer ${bobToken}` },
      });
      const detail = JSON.parse(detailRes.payload) as {
        item: { aiSummary?: string; status?: string };
      };
      expect(detail.item.status).toBe("resolved");
      expect(detail.item.aiSummary).toContain("Problème");
    });

    it("gives the summary every visible reply, whatever its author_id holds", async () => {
      const bobToken = app.jwt.sign({ sub: "bob@dev.local", role: "student" });
      const aliceToken = app.jwt.sign({ sub: "alice@dev.local", role: "mentor" });
      const title = `Summarize my replies ${randomUUID()}`;
      const createRes = await app.inject({
        method: "POST",
        url: "/help-requests",
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { title, body: "J'ai un bug TypeScript" },
      });
      const { item } = JSON.parse(createRes.payload) as { item: { id: string } };

      // Stored with the user id, like every reply since June 2026.
      const replyRes = await app.inject({
        method: "POST",
        url: `/help-requests/${item.id}/responses`,
        headers: { authorization: `Bearer ${aliceToken}` },
        payload: { body: "Reply by user id" },
      });
      expect(replyRes.statusCode).toBe(201);

      const later = (seconds: number) => new Date(Date.now() + seconds * 1000);
      const reply = (
        seconds: number,
        authorId: string,
        body: string,
        flaggedForModeration = false,
      ) => ({
        helpRequestId: item.id,
        authorId,
        body,
        flaggedForModeration,
        createdAt: later(seconds),
      });
      await db.insert(responses).values([
        reply(10, "alice@dev.local", "Reply by email"),
        reply(20, "bob", "Reply by short name"),
        reply(30, "grace.hopper@gone.local", "Reply by unknown email"),
        reply(40, randomUUID(), "Reply by unknown id"),
        reply(50, "alice@dev.local", "Reply under moderation", true),
      ]);

      await app.inject({
        method: "PATCH",
        url: `/help-requests/${item.id}`,
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { status: "resolved" },
      });

      const inputs: AgentSummaryGenerateBody[] = [];
      await processPendingSummaryEvents(db, {
        generateSummary: async (input) => {
          inputs.push(input);
          return { summary: "Problème : bug TS. Solution : typer." };
        },
      });

      expect(inputs.find((input) => input.title === title)?.responses).toEqual([
        { authorName: "Alice Mentor", body: "Reply by user id" },
        { authorName: "Alice", body: "Reply by email" },
        { authorName: "Bob", body: "Reply by short name" },
        { authorName: "Grace Hopper", body: "Reply by unknown email" },
        { authorName: "Membre", body: "Reply by unknown id" },
      ]);
    });
  },
);

describe("OpenAPI", () => {
  const openapiPath = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
    "openapi.yaml",
  );

  it("openapi.yaml describes GET /feed as FeedResponse", () => {
    const spec = parseYaml(readFileSync(openapiPath, "utf8")) as {
      paths: Record<
        string,
        { get?: { responses?: { "200"?: { content?: unknown } } } }
      >;
      components: { schemas: Record<string, unknown> };
    };
    const feedGet = spec.paths["/feed"]?.get;
    expect(feedGet).toBeDefined();
    const schemaRef = (
      feedGet?.responses?.["200"]?.content as {
        "application/json"?: { schema?: { $ref?: string } };
      }
    )?.["application/json"]?.schema?.$ref;
    expect(schemaRef).toBe("#/components/schemas/FeedResponse");
    expect(spec.components.schemas.FeedResponse).toBeDefined();
  });

  it("serves Swagger UI at /docs when docs are enabled", async () => {
    const prevAppEnv = process.env.APP_ENV;
    delete process.env.APP_ENV;
    const app = await buildApp({ pool: null });
    try {
      expect(isOpenApiDocsEnabled()).toBe(true);
      const res = await app.inject({ method: "GET", url: "/docs" });
      expect(res.statusCode).toBe(200);
      expect(res.headers["content-type"]).toMatch(/text\/html/);
    } finally {
      if (prevAppEnv !== undefined) {
        process.env.APP_ENV = prevAppEnv;
      }
      await app.close();
    }
  });

  it("does not expose /docs when APP_ENV is production", async () => {
    const prevAppEnv = process.env.APP_ENV;
    process.env.APP_ENV = "production";
    const app = await buildApp({ pool: null });
    try {
      expect(isOpenApiDocsEnabled()).toBe(false);
      const res = await app.inject({ method: "GET", url: "/docs" });
      expect(res.statusCode).toBe(404);
    } finally {
      if (prevAppEnv !== undefined) {
        process.env.APP_ENV = prevAppEnv;
      } else {
        delete process.env.APP_ENV;
      }
      await app.close();
    }
  });
});
