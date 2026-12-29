import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../app";
import { isUuid } from "../auth/passkey/config";
import { helpRequests, responses } from "../db/schema";
import { demoHelpRequests, demoResponses } from "../db/seed-demo-data";
import { ensureMigrated } from "../test/ensure-migrated.js";

const seedPassword =
  process.env.DEV_SEED_PASSWORD?.trim() || process.env.MVP_LOGIN_PASSWORD?.trim() || "";

const migration = readFileSync(
  path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../drizzle/0049_account_author_ids.sql",
  ),
  "utf8",
);

/**
 * Before 15 June 2026, `author_id` held what the member typed at login: a short
 * name (`bob`), then an email. Neither proves who a new member is, so migration
 * 0049 gives these rows to their account and the API compares account ids only.
 */
describe.skipIf(!process.env.DATABASE_URL)("old author ids (database)", () => {
  let pool: pg.Pool;
  let db: ReturnType<typeof drizzle>;
  let app: Awaited<ReturnType<typeof buildApp>>;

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

  /** Signs up through the public route, like any new member. */
  async function signUp(email: string) {
    const res = await app.inject({
      method: "POST",
      url: "/auth/register",
      payload: {
        email,
        password: "long-enough-password",
        fullName: "New Member",
        acceptCgu: true,
      },
    });
    expect(res.statusCode, res.payload).toBeLessThan(300);
    const { userId } = JSON.parse(res.payload) as { userId: string };
    const token = app.jwt.sign({ sub: userId, role: "student" });
    return { id: userId, headers: { authorization: `Bearer ${token}` } };
  }

  async function requestBy(authorId: string, flagged = false) {
    const [request] = await db
      .insert(helpRequests)
      .values({
        title: `Request ${randomUUID()}`,
        body: "Original",
        authorId,
        responsesCount: 1,
        flaggedForModeration: flagged,
      })
      .returning({ id: helpRequests.id });
    const [response] = await db
      .insert(responses)
      .values({ helpRequestId: request!.id, body: "Original", authorId })
      .returning({ id: responses.id });
    const url = `/help-requests/${request!.id}`;
    return { id: request!.id, url, responseUrl: `${url}/responses/${response!.id}` };
  }

  /** Status of each author-only action, for this member. */
  async function tryEverything(
    member: { headers: Record<string, string> },
    target: { url: string; responseUrl: string },
  ) {
    const attempts = {
      editRequest: ["PATCH", target.url, { title: `Taken over ${randomUUID()}` }],
      callMentor: ["POST", `${target.url}/help-mentor`, undefined],
      editResponse: ["PATCH", target.responseUrl, { body: "Taken over" }],
      deleteResponse: ["DELETE", target.responseUrl, undefined],
      deleteRequest: ["DELETE", target.url, undefined],
    } as const;
    const statuses: Record<string, number> = {};
    for (const [name, [method, url, payload]] of Object.entries(attempts)) {
      const res = await app.inject({
        method,
        url,
        headers: member.headers,
        ...(payload ? { payload } : {}),
      });
      statuses[name] = res.statusCode;
    }
    return statuses;
  }

  const ALL_FORBIDDEN = {
    editRequest: 403,
    callMentor: 403,
    editResponse: 403,
    deleteResponse: 403,
    deleteRequest: 403,
  };

  async function get(url: string, member: { headers: Record<string, string> }) {
    const res = await app.inject({ method: "GET", url, headers: member.headers });
    return { status: res.statusCode, body: JSON.parse(res.payload) as { items?: unknown[] } };
  }

  it("gives a new member no right on an old request signed with their short name", async () => {
    const shortName = `old-${randomUUID().slice(0, 8)}`;
    const old = await requestBy(shortName);
    const moderated = await requestBy(shortName, true);
    const stranger = await signUp(`${shortName}@elsewhere.test`);

    expect(await tryEverything(stranger, old)).toEqual(ALL_FORBIDDEN);
    expect((await get(moderated.url, stranger)).status).toBe(404);
    expect((await get("/me/help-requests", stranger)).body.items).toEqual([]);
  });

  it("gives a new member no right on an old request signed with their address", async () => {
    // Nobody had this account when the request was written.
    const email = `late-${randomUUID().slice(0, 8)}@test.local`;
    const old = await requestBy(email);
    const stranger = await signUp(email);

    expect(await tryEverything(stranger, old)).toEqual(ALL_FORBIDDEN);
    expect((await get("/me/help-requests", stranger)).body.items).toEqual([]);
  });

  it("gives no right to a member whose address starts with the author's id", async () => {
    const author = await signUp(`author-${randomUUID().slice(0, 8)}@test.local`);
    const recent = await requestBy(author.id);
    const stranger = await signUp(`${author.id}@elsewhere.test`);

    expect(await tryEverything(stranger, recent)).toEqual(ALL_FORBIDDEN);
    expect((await get("/me/help-requests", stranger)).body.items).toEqual([]);

    expect((await get("/me/help-requests", author)).body.items).toHaveLength(1);
    expect(await tryEverything(author, recent)).toEqual({
      editRequest: 200,
      callMentor: 200,
      editResponse: 200,
      deleteResponse: 204,
      deleteRequest: 204,
    });
  });

  it.skipIf(!seedPassword)("keeps account ids only in the seeded content", async () => {
    // Seeded by `db:migrate`, before the suites run.
    const { rows } = await pool.query(
      `SELECT author_id FROM help_requests WHERE id = ANY($1)
       UNION ALL SELECT author_id FROM responses WHERE id = ANY($2)`,
      [demoHelpRequests().map((row) => row.id), demoResponses().map((row) => row.id)],
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(isUuid(row.author_id), row.author_id).toBe(true);
  });

  describe("migration 0049", () => {
    const T = {
      before: "2026-05-20T10:00:00Z",
      signUp: "2026-06-05T10:00:00Z",
      written: "2026-06-10T10:00:00Z",
      later: "2026-06-20T10:00:00Z",
    };

    /** Runs `check` on empty copies of the tables: the real ones serve other suites. */
    async function onCopies(check: (client: pg.PoolClient) => Promise<void>) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("CREATE SCHEMA before_0049");
        for (const table of ["users", "help_requests", "responses", "likes", "bookmarks"]) {
          await client.query(
            `CREATE TABLE before_0049.${table} (LIKE public.${table} INCLUDING ALL)`,
          );
        }
        await client.query("SET LOCAL search_path TO before_0049");
        await check(client);
      } finally {
        await client.query("ROLLBACK");
        client.release();
      }
    }

    async function addUser(client: pg.PoolClient, email: string, createdAt: string) {
      const { rows } = await client.query<{ id: string }>(
        "INSERT INTO users (email, role, created_at) VALUES ($1, 'student', $2) RETURNING id",
        [email, createdAt],
      );
      return rows[0]!.id;
    }

    async function addRequest(client: pg.PoolClient, authorId: string, createdAt: string) {
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO help_requests (title, author_id, created_at, likes_count, bookmarks_count)
         VALUES ('Old', $1, $2, 3, 3) RETURNING id`,
        [authorId, createdAt],
      );
      await client.query(
        "INSERT INTO responses (help_request_id, body, author_id, created_at) VALUES ($1, 'Old', $2, $3)",
        [rows[0]!.id, authorId, createdAt],
      );
      return rows[0]!.id;
    }

    it("gives old rows to the account that wrote them, and to nobody else", async () => {
      await onCopies(async (client) => {
        const ada = await addUser(client, "ada@test.local", T.signUp);
        const bob = await addUser(client, "bob@dev.local", T.signUp);
        await addUser(client, "carol@test.local", T.later);
        await addUser(client, "dave@test.local", T.signUp);

        const cases: [written: string, at: string, expected: string][] = [
          [ada, T.later, ada],
          ["ada@test.local", T.written, ada],
          [" Ada@Test.local", T.written, ada],
          // The seeded accounts were created after their first requests.
          ["bob", T.before, bob],
          ["Bob", T.before, bob],
          ["bob@dev.local", T.before, bob],
          // Carol signed up after someone wrote with this address.
          ["carol@test.local", T.written, "carol@test.local"],
          // Anyone could type this name.
          ["dave", T.written, "dave"],
          ["gone@test.local", T.written, "gone@test.local"],
        ];
        const ids: string[] = [];
        for (const [written, at] of cases) ids.push(await addRequest(client, written, at));

        const authors = async (table: string, key: string) => {
          const { rows } = await client.query(`SELECT ${key} AS id, author_id FROM ${table}`);
          return ids.map((id) => rows.find((row) => row.id === id)!.author_id as string);
        };
        const expected = cases.map(([, , author]) => author);
        // The second run must change nothing.
        for (let run = 0; run < 2; run += 1) {
          await client.query(migration);
          expect(await authors("help_requests", "id")).toEqual(expected);
          expect(await authors("responses", "help_request_id")).toEqual(expected);
        }
      });
    });

    it.each(["likes", "bookmarks"])("keeps one of the %s a member gave twice", async (table) => {
      await onCopies(async (client) => {
        const ada = await addUser(client, "ada@test.local", T.signUp);
        const eve = await addUser(client, "eve@test.local", T.signUp);
        const twice = await addRequest(client, eve, T.written);
        const once = await addRequest(client, eve, T.written);
        const add = (userId: string, requestId: string, at: string) =>
          client.query(
            `INSERT INTO ${table} (user_id, help_request_id, created_at) VALUES ($1, $2, $3)`,
            [userId, requestId, at],
          );
        await add("ada@test.local", twice, T.written);
        await add(ada, twice, T.later);
        await add(eve, twice, T.later);
        await add("ada@test.local", once, T.written);

        for (let run = 0; run < 2; run += 1) {
          await client.query(migration);
          const kept = await client.query(
            `SELECT user_id, help_request_id, created_at FROM ${table}`,
          );
          expect(kept.rows).toHaveLength(3);
          expect(kept.rows).toEqual(
            expect.arrayContaining([
              { user_id: ada, help_request_id: twice, created_at: new Date(T.written) },
              { user_id: eve, help_request_id: twice, created_at: new Date(T.later) },
              { user_id: ada, help_request_id: once, created_at: new Date(T.written) },
            ]),
          );
          const counts = await client.query(`SELECT id, ${table}_count AS n FROM help_requests`);
          expect(counts.rows.find((row) => row.id === twice).n).toBe(2);
          expect(counts.rows.find((row) => row.id === once).n).toBe(3);
        }
      });
    });
  });
});
