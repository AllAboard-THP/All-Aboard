import { randomUUID } from "node:crypto";
import pg from "pg";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FeedResponse, ProjectSpotsResponse } from "@allaboard/types";
import { buildApp } from "../app";
import {
  helpRequests,
  projectContributors,
  projects,
  projectSkills,
  projectSpots,
  skills,
  subjects,
  users,
} from "../db/schema";
import { PROJECT_CONTRIBUTORS_MAX } from "../lib/project-team";
import { ensureMigrated } from "../test/ensure-migrated.js";

type User = { id: string };

describe.skipIf(!process.env.DATABASE_URL)("projects in the feed (database)", () => {
  let pool: pg.Pool;
  let db: ReturnType<typeof drizzle>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  const run = randomUUID().slice(0, 8);
  const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
  const daysAgo = (days: number) => minutesAgo(days * 24 * 60);

  async function createUser(name: string): Promise<User> {
    const [row] = await db
      .insert(users)
      .values({
        email: `feed-${name}-${run}@test.local`,
        passwordHash: null,
        role: "student",
        fullName: `${name} ${run}`,
      })
      .returning({ id: users.id });
    return row!;
  }
  /** `word` is what the search finds: suites share the feed. */
  async function createProject(owner: User, word: string, title: string, createdAt: Date) {
    const [row] = await db
      .insert(projects)
      .values({ ownerId: owner.id, title, summary: `A map, ${word}.`, createdAt })
      .returning({ id: projects.id });
    return row!.id;
  }
  async function createSpot(projectId: string, title: string, createdAt: Date) {
    const [row] = await db
      .insert(projectSpots)
      .values({
        projectId,
        title,
        description: "Draw the home page.",
        createdAt,
        openedAt: createdAt,
      })
      .returning({ id: projectSpots.id });
    return row!.id;
  }
  async function createRequest(
    author: User,
    word: string,
    title: string,
    createdAt: Date,
    more: Partial<typeof helpRequests.$inferInsert> = {},
  ) {
    const [row] = await db
      .insert(helpRequests)
      .values({ authorId: author.id, title: `${title} ${word}`, createdAt, ...more })
      .returning({ id: helpRequests.id });
    return row!.id;
  }
  async function feed(query: string): Promise<FeedResponse> {
    const res = await app.inject({ method: "GET", url: `/feed?${query}` });
    expect(res.statusCode, res.payload).toBe(200);
    return JSON.parse(res.payload) as FeedResponse;
  }
  /** Ids of a page, in the order the site shows them. */
  function idsOf(page: FeedResponse): string[] {
    return [
      ...page.items.map((one) => ({ id: one.id, date: one.createdAt })),
      ...(page.projects ?? []).map((one) => ({ id: one.project.id, date: one.news.date })),
    ]
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((one) => one.id);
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

  it("mixes projects and requests by date, in pages, with a type", async () => {
    const word = `mix${run}`;
    const alice = await createUser("mix");
    const r1 = await createRequest(alice, word, "First", minutesAgo(10));
    const p2 = await createProject(alice, word, "Bike map", minutesAgo(20));
    const p3 = await createProject(alice, word, "Tram map", minutesAgo(30));
    const r4 = await createRequest(alice, word, "Fourth", minutesAgo(40));
    const p5 = await createProject(alice, word, "Bus map", minutesAgo(50));
    const all = [r1, p2, p3, r4, p5];

    const whole = await feed(`type=all&q=${word}`);
    expect(idsOf(whole)).toEqual(all);
    expect(whole.pagination).toMatchObject({ total: 5 });
    expect(whole.projects!.map((one) => one.project.id)).toEqual([p2, p3, p5]);

    const pages = await Promise.all(
      [1, 2, 3, 4].map((page) => feed(`type=all&q=${word}&limit=2&page=${page}`)),
    );
    expect(pages.map(idsOf)).toEqual([[r1, p2], [p3, r4], [p5], []]);
    expect(pages.every((page) => page.pagination!.total === 5)).toBe(true);

    const only = await feed(`type=projects&q=${word}&limit=2&page=2`);
    expect([only.items, idsOf(only), only.pagination!.total]).toEqual([[], [p5], 3]);

    // Who asks for nothing new gets the answer they know.
    for (const query of ["", "type=requests&", "type=other&"]) {
      const requests = await feed(`${query}q=${word}`);
      expect(requests).not.toHaveProperty("projects");
      expect([idsOf(requests), requests.pagination!.total]).toEqual([[r1, r4], 2]);
    }
  });

  it("gives each project one line, for its latest news", async () => {
    const word = `news${run}`;
    const alice = await createUser("news");
    const id = await createProject(alice, word, "Bike map", daysAgo(20));
    const between = await createRequest(alice, word, "Between", daysAgo(10));
    const [skill] = await db
      .insert(skills)
      .values({ slug: `feed-${run}`, label: `Feed ${run}`, active: false })
      .returning({ id: skills.id });
    await db.insert(projectSkills).values({ projectId: id, skillId: skill!.id });
    /** The project's news, and whether it is above the request. */
    async function line() {
      const page = await feed(`type=all&q=${word}`);
      expect(page.projects).toHaveLength(1);
      const { kind, text } = page.projects![0]!.news;
      return [kind, text, idsOf(page)[0] === id];
    }
    const created = ["created", `A map, ${word}.`, false];

    const { projects: lines } = await feed(`type=projects&q=${word}`);
    expect(lines).toEqual([
      {
        project: {
          id,
          title: "Bike map",
          skills: [expect.objectContaining({ id: skill!.id })],
          voteCount: 0,
          lookingForHelp: false,
          openSpots: [],
        },
        news: {
          kind: "created",
          text: `A map, ${word}.`,
          date: expect.any(String),
          person: expect.objectContaining({ id: alice.id }),
        },
      },
    ]);
    expect(await line()).toEqual(created);

    const older = await createSpot(id, "Design", daysAgo(12));
    expect(await line()).toEqual(["spot", "Design", false]);
    const newer = await createSpot(id, "Tests", daysAgo(5));
    expect(await line()).toEqual(["spot", "Tests", true]);
    expect((await feed(`type=all&q=${word}`)).projects![0]!.project.openSpots).toHaveLength(2);

    // The news before comes back.
    await db.update(projectSpots).set({ status: "filled" }).where(eq(projectSpots.id, newer));
    expect(await line()).toEqual(["spot", "Design", false]);
    await db.update(projectSpots).set({ openedAt: daysAgo(31) }).where(eq(projectSpots.id, older));
    expect(await line()).toEqual(created);

    // Open again through the API: listed, at the date it was created.
    const res = await app.inject({
      method: "PATCH",
      url: `/projects/${id}/spots/${older}`,
      headers: { authorization: `Bearer ${app.jwt.sign({ sub: alice.id })}` },
      payload: { status: "open" },
    });
    expect((JSON.parse(res.payload) as ProjectSpotsResponse).items[0]?.state).toBe("open");
    expect(await line()).toEqual(["spot", "Design", false]);
    await db.update(projects).set({ updatedAt: new Date() }).where(eq(projects.id, id));
    expect(idsOf(await feed(`type=all&q=${word}`))).toEqual([between, id]);

    // A full team hides its spots.
    const members = await Promise.all(
      Array.from({ length: PROJECT_CONTRIBUTORS_MAX }, (_, n) => createUser(`news-${n}`)),
    );
    await db
      .insert(projectContributors)
      .values(members.map((member) => ({ projectId: id, userId: member.id })));
    expect(await line()).toEqual(created);

    await db.update(projects).set({ deletedAt: new Date() }).where(eq(projects.id, id));
    const without = await feed(`type=all&q=${word}`);
    expect([idsOf(without), without.projects, without.pagination!.total]).toEqual([
      [between],
      [],
      1,
    ]);
  });

  it("searches the title and the summary, and leaves flagged requests out", async () => {
    const word = `find${run}`;
    const alice = await createUser("find");
    const byTitle = await createProject(alice, "other", `Map ${word}`, minutesAgo(3));
    const bySummary = await createProject(alice, word, "Tram map", minutesAgo(4));
    await createRequest(alice, word, "Flagged", minutesAgo(1), { flaggedForModeration: true });
    await createRequest(alice, word, "Deleted", minutesAgo(2), { deletedAt: new Date() });
    expect(idsOf(await feed(`type=all&q=${word.toUpperCase()}`))).toEqual([byTitle, bySummary]);
  });

  it("lists requests only with a subject or a tag, whatever the type", async () => {
    const word = `subj${run}`;
    const alice = await createUser("subject");
    const [subject] = await db
      .insert(subjects)
      .values({ slug: `feed-${run}`, name: `Feed ${run}` })
      .returning({ id: subjects.id });
    await createProject(alice, word, "Bike map", minutesAgo(1));
    const id = await createRequest(alice, word, "Tagged", minutesAgo(2), {
      subjectId: subject!.id,
      tags: [word],
    });
    for (const filter of [`subject=feed-${run}`, `tag=${word}`]) {
      for (const type of ["all", "projects"]) {
        const page = await feed(`type=${type}&${filter}`);
        expect(page).not.toHaveProperty("projects");
        expect(idsOf(page)).toEqual([id]);
      }
    }
  });
});
