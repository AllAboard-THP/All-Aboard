import { randomUUID } from "node:crypto";
import pg from "pg";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  AdminProjectReportsResponse,
  FeedResponse,
  ProjectResponse,
  ProjectUpdate,
} from "@allaboard/types";
import { buildApp } from "../app";
import {
  denylistPatterns,
  projectContributors,
  projects,
  projectSpots,
  projectUpdates,
  users,
} from "../db/schema";
import { PROJECT_UPDATES_PER_DAY, PROJECT_UPDATES_SHOWN } from "../lib/project-updates";
import { ensureMigrated } from "../test/ensure-migrated.js";

type User = { id: string };
type Method = "GET" | "POST" | "PATCH" | "DELETE";

const TEXT = "The map now covers the whole city.";

describe.skipIf(!process.env.DATABASE_URL)("updates of a project (database)", () => {
  let pool: pg.Pool;
  let db: ReturnType<typeof drizzle>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  const run = randomUUID().slice(0, 8);
  const banned = `forbidden${run}`;
  const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  async function createUser(name: string, role: "student" | "admin" = "student"): Promise<User> {
    const [row] = await db
      .insert(users)
      .values({
        email: `updates-${name}-${run}@test.local`,
        passwordHash: null,
        role,
        fullName: `${name} ${run}`,
      })
      .returning({ id: users.id });
    return row!;
  }
  /** `word` is in the title: suites share the feed. */
  async function createProject(owner: User, word = "map", createdAt = new Date()) {
    const [row] = await db
      .insert(projects)
      .values({ ownerId: owner.id, title: `Bike ${word}`, summary: "A map of bike lanes.", createdAt })
      .returning({ id: projects.id });
    return row!.id;
  }
  /** On the team, credited or not yet. */
  const join = (projectId: string, member: User, confirmed = true) =>
    db.insert(projectContributors).values({
      projectId,
      userId: member.id,
      status: "accepted",
      statusChangedAt: new Date(),
      confirmedAt: confirmed ? new Date() : null,
    });
  const setMember = (
    projectId: string,
    member: User,
    values: Partial<typeof projectContributors.$inferInsert>,
  ) =>
    db
      .update(projectContributors)
      .set(values)
      .where(
        and(
          eq(projectContributors.projectId, projectId),
          eq(projectContributors.userId, member.id),
        ),
      );
  const call = (user: User | null, method: Method, url: string, payload?: object) =>
    app.inject({
      method,
      url,
      headers: user ? { authorization: `Bearer ${app.jwt.sign({ sub: user.id })}` } : {},
      ...(payload ? { payload } : {}),
    });
  type Res = Awaited<ReturnType<typeof call>>;
  async function ok<T>(request: Promise<Res>): Promise<T> {
    const res = await request;
    expect([200, 201, 204], res.payload).toContain(res.statusCode);
    return (res.payload ? JSON.parse(res.payload) : null) as T;
  }
  async function refused(request: Promise<Res>, status: number, error: string) {
    const res = await request;
    expect([res.statusCode, JSON.parse(res.payload)]).toEqual([status, { error }]);
  }
  const post = (user: User | null, projectId: string, body = TEXT) =>
    call(user, "POST", `/projects/${projectId}/updates`, { body });
  const edit = (user: User, projectId: string, id: string, body: string) =>
    call(user, "PATCH", `/projects/${projectId}/updates/${id}`, { body });
  const remove = (user: User | null, projectId: string, id: string) =>
    call(user, "DELETE", `/projects/${projectId}/updates/${id}`);
  const read = async (projectId: string): Promise<ProjectUpdate[]> =>
    (await ok<ProjectResponse>(call(null, "GET", `/projects/${projectId}`))).item.updates!;
  /** Straight to the table: the daily limit is not what is tested there. */
  async function write(projectId: string, author: User, body: string, createdAt: Date) {
    const [row] = await db
      .insert(projectUpdates)
      .values({ projectId, authorId: author.id, body, createdAt })
      .returning({ id: projectUpdates.id });
    return row!.id;
  }

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    db = drizzle(pool);
    await ensureMigrated(process.env.DATABASE_URL!);
    await db.insert(denylistPatterns).values({ label: banned, pattern: banned });
    app = await buildApp({ pool, evaluateModeration: async () => true });
  });
  afterAll(async () => {
    await db.delete(denylistPatterns).where(eq(denylistPatterns.pattern, banned));
    await app.close();
    await pool.end();
  });

  it("is written by the owner and the credited team, and read by everyone", async () => {
    const [alice, bob, carol, dan, admin] = await Promise.all([
      createUser("a-owner"),
      createUser("a-team"),
      createUser("a-joined"),
      createUser("a-other"),
      createUser("a-admin", "admin"),
    ]);
    const id = await createProject(alice);
    expect(await read(id)).toEqual([]);
    await join(id, bob);
    await join(id, carol, false);

    const { item } = await ok<ProjectResponse>(post(alice, id, `  First line.\r\n\r\n\n \nSecond.  `));
    expect(item.updates).toEqual([
      {
        id: expect.any(String),
        body: "First line.\n\nSecond.",
        author: expect.objectContaining({ id: alice.id }),
        createdAt: expect.any(String),
      },
    ]);
    await ok(post(bob, id));
    expect((await read(id)).map((one) => one.author.id)).toEqual([bob.id, alice.id]);

    expect((await post(null, id)).statusCode).toBe(401);
    for (const user of [carol, dan, admin]) await refused(post(user, id), 403, "forbidden");
    // Once the owner has said that she contributed.
    await setMember(id, carol, { confirmedAt: new Date() });
    await ok(post(carol, id));

    await refused(post(alice, randomUUID()), 404, "project_not_found");
    await refused(post(alice, "not-an-id"), 404, "project_not_found");
    for (const body of ["Too short", "x".repeat(501), "  \n \n   a   \n "]) {
      await refused(post(alice, id, body), 400, "invalid_body");
    }
    await refused(post(alice, id, `Something ${banned} here`), 422, "content_rejected");
    expect(await read(id)).toHaveLength(3);
  });

  it("stops at 3 a day, all projects together, deleted ones included", async () => {
    const alice = await createUser("b-owner");
    const [one, other] = [await createProject(alice), await createProject(alice)];
    await write(other, alice, "From yesterday, and a bit more.", daysAgo(1.1));
    await ok(post(alice, one));
    const [first] = await read(one);
    await ok(remove(alice, one, first!.id));
    for (let n = 1; n < PROJECT_UPDATES_PER_DAY; n += 1) await ok(post(alice, other));
    await refused(post(alice, one), 429, "rate_limited");
    // Correcting is not posting.
    const [latest] = await read(other);
    await ok(edit(alice, other, latest!.id, "Another way to say it."));
  });

  it("is corrected by its author alone, while on the team", async () => {
    const [alice, bob] = await Promise.all([createUser("c-owner"), createUser("c-team")]);
    const id = await createProject(alice);
    await join(id, bob);
    const mine = await write(id, bob, TEXT, daysAgo(2));
    await write(id, alice, "The latest one, by the owner.", daysAgo(1));

    await ok(edit(bob, id, mine, TEXT));
    expect((await read(id))[1]).not.toHaveProperty("editedAt");
    await ok(edit(bob, id, mine, "The map covers half of the city."));
    const [, edited] = await read(id);
    expect(edited).toMatchObject({
      id: mine,
      body: "The map covers half of the city.",
      createdAt: expect.any(String),
      editedAt: expect.any(String),
    });
    await refused(edit(alice, id, mine, "Words Bob never said."), 403, "forbidden");
    await refused(edit(bob, id, mine, `Something ${banned} here`), 422, "content_rejected");
    await refused(edit(bob, id, randomUUID(), TEXT), 404, "update_not_found");
    await refused(edit(bob, id, "not-an-id", TEXT), 404, "update_not_found");
    const elsewhere = await createProject(alice);
    await refused(edit(alice, elsewhere, mine, TEXT), 404, "update_not_found");

    await setMember(id, bob, { status: "left" });
    await refused(edit(bob, id, mine, TEXT), 403, "forbidden");
    await refused(post(bob, id), 403, "forbidden");
    // What they wrote stays, and stays theirs to delete.
    expect(await read(id)).toHaveLength(2);
    await ok(remove(bob, id, mine));
    expect(await read(id)).toHaveLength(1);
  });

  it("is deleted by its author, the owner or an admin, and leaves no text", async () => {
    const [alice, bob, carol, admin] = await Promise.all([
      createUser("d-owner"),
      createUser("d-team"),
      createUser("d-other"),
      createUser("d-admin", "admin"),
    ]);
    const id = await createProject(alice);
    await join(id, bob);
    const ids = await Promise.all(
      [1, 2, 3, 4].map((n) => write(id, n === 4 ? alice : bob, `Update number ${n}.`, daysAgo(n))),
    );
    expect((await remove(null, id, ids[0]!)).statusCode).toBe(401);
    await refused(remove(carol, id, ids[0]!), 403, "forbidden");
    await refused(remove(bob, id, ids[3]!), 403, "forbidden");
    await ok(remove(bob, id, ids[0]!));
    await ok(remove(alice, id, ids[1]!));
    await ok(remove(admin, id, ids[2]!));
    await refused(remove(alice, id, ids[2]!), 404, "update_not_found");
    await refused(edit(bob, id, ids[0]!, TEXT), 404, "update_not_found");
    expect((await read(id)).map((one) => one.body)).toEqual(["Update number 4."]);
    const rows = await db
      .select({ body: projectUpdates.body })
      .from(projectUpdates)
      .where(and(eq(projectUpdates.projectId, id), eq(projectUpdates.authorId, bob.id)));
    expect(rows).toEqual([{ body: null }, { body: null }, { body: null }]);
  });

  it("shows the latest ones only, and on the project page only", async () => {
    const alice = await createUser("e-owner");
    const id = await createProject(alice);
    for (let n = 0; n <= PROJECT_UPDATES_SHOWN; n += 1) {
      await write(id, alice, `Update number ${n}.`, daysAgo(30 - n));
    }
    const shown = await read(id);
    expect(shown).toHaveLength(PROJECT_UPDATES_SHOWN);
    expect(shown[0]!.body).toBe(`Update number ${PROJECT_UPDATES_SHOWN}.`);
    const profile = await call(null, "GET", `/users/${alice.id}/projects`);
    expect(profile.payload).not.toContain("Update number");
  });

  it("is the line of the project in the feed, until it is deleted", async () => {
    const word = `news${run}`;
    const [alice, bob] = await Promise.all([createUser("f-owner"), createUser("f-team")]);
    const id = await createProject(alice, word, daysAgo(20));
    await join(id, bob);
    async function line() {
      const { projects: lines } = await ok<FeedResponse>(
        call(null, "GET", `/feed?type=all&q=${word}`),
      );
      expect(lines).toHaveLength(1);
      const { kind, text, person } = lines![0]!.news;
      return [kind, text, person.id];
    }
    const older = await write(id, alice, "The first version is out.", daysAgo(15));
    expect(await line()).toEqual(["update", "The first version is out.", alice.id]);
    await db.insert(projectSpots).values({
      projectId: id,
      title: "Design",
      description: "Draw the home page.",
      createdAt: daysAgo(10),
      openedAt: daysAgo(10),
    });
    expect(await line()).toEqual(["spot", "Design", alice.id]);
    // Correcting the older one does not bring it back.
    await ok(edit(alice, id, older, "The first version is online."));
    expect(await line()).toEqual(["spot", "Design", alice.id]);

    await ok(post(bob, id));
    expect(await line()).toEqual(["update", TEXT, bob.id]);
    const [latest] = await read(id);
    await ok(remove(alice, id, latest!.id));
    expect(await line()).toEqual(["spot", "Design", alice.id]);
  });

  it("stays in a report, even once deleted", async () => {
    const [alice, carol, admin] = await Promise.all([
      createUser("g-owner"),
      createUser("g-reporter"),
      createUser("g-admin", "admin"),
    ]);
    const id = await createProject(alice);
    for (let n = 1; n <= 6; n += 1) await write(id, alice, `Update number ${n}.`, daysAgo(10 - n));
    await ok(call(carol, "POST", `/projects/${id}/reports`, { reason: "inappropriate" }));
    const [latest] = await read(id);
    await ok(remove(alice, id, latest!.id));
    const { items } = await ok<AdminProjectReportsResponse>(
      call(admin, "GET", "/admin/project-reports"),
    );
    const { updates } = items.find((one) => one.project.id === id)!.reported;
    expect(updates.map((one) => one.body)).toEqual(
      [6, 5, 4, 3, 2].map((n) => `Update number ${n}.`),
    );
    expect(updates[0]!.author?.id).toBe(alice.id);
  });
});
