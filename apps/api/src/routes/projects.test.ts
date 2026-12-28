import { randomUUID } from "node:crypto";
import pg from "pg";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  CreateHelpRequestResponse,
  FeedResponse,
  HelpRequestDetailResponse,
  ProjectReadmeResponse,
  ProjectResponse,
  ProjectsResponse,
  ProjectVoteResponse,
  UserProjectSkillVouchesResponse,
  UserProjectsResponse,
} from "@allaboard/types";
import { buildApp } from "../app";
import { defaultSeedSkills, seedSkills, seedUsers } from "../db/seed";
import {
  helpRequests,
  outboxEvents,
  projects,
  projectSkills,
  projectVotes,
  projectVoteSkills,
  skills,
  users,
} from "../db/schema";
import { ensureMigrated } from "../test/ensure-migrated.js";
import {
  PROJECT_VOTE_CHANGED,
  PROJECT_VOTES_PER_DAY,
  PROJECTS_PAGE_SIZE,
  PROJECTS_PER_DAY,
} from "./projects";
import type { GithubFetch } from "../lib/github-readme";

const seedPassword =
  process.env.DEV_SEED_PASSWORD?.trim() ||
  process.env.MVP_LOGIN_PASSWORD?.trim() ||
  "";

describe.skipIf(!process.env.DATABASE_URL || !seedPassword)(
  "projects (database)",
  () => {
    let pool: pg.Pool;
    let db: ReturnType<typeof drizzle>;
    let app: Awaited<ReturnType<typeof buildApp>>;
    let skillId: string;
    /** What the fake GitHub API answers next. */
    let github: { status: number; body?: unknown } = { status: 404 };
    const githubFetch: GithubFetch = async () =>
      new Response(github.body === undefined ? null : JSON.stringify(github.body), {
        status: github.status,
      });
    const run = randomUUID().slice(0, 8);

    async function createUser(name: string, role: "student" | "mentor" | "admin" = "student") {
      const email = `project-${name}-${run}@test.local`;
      await seedUsers(db, [
        { email, role, password: seedPassword, fullName: `${name} ${run}` },
      ]);
      const [row] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      return row!;
    }

    async function call(
      user: { id: string } | null,
      method: "GET" | "POST" | "PATCH" | "DELETE",
      url: string,
      payload?: Record<string, unknown>,
    ) {
      return app.inject({
        method,
        url,
        headers: user ? { authorization: `Bearer ${app.jwt.sign({ sub: user.id })}` } : {},
        ...(payload ? { payload } : {}),
      });
    }

    async function createProject(
      owner: { id: string },
      overrides: Record<string, unknown> = {},
    ) {
      const res = await call(owner, "POST", "/projects", {
        title: `Bike map ${run}`,
        summary: "A map of bike lanes built with open data.",
        bodyMarkdown: "# Bike map\n\nBuilt with **Next.js** and OpenStreetMap.",
        githubRepoUrl: "https://github.com/allaboard-demo/bike-map",
        skillIds: [skillId],
        ...overrides,
      });
      expect(res.statusCode).toBe(201);
      return (JSON.parse(res.payload) as ProjectResponse).item;
    }

    beforeAll(async () => {
      pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
      db = drizzle(pool);
      await ensureMigrated(process.env.DATABASE_URL!);
      await seedSkills(db, defaultSeedSkills());
      const [row] = await db
        .select({ id: skills.id })
        .from(skills)
        .where(eq(skills.slug, "typescript"))
        .limit(1);
      skillId = row!.id;
      app = await buildApp({ pool, evaluateModeration: async () => true, githubFetch });
    });

    afterAll(async () => {
      await app.close();
      await pool.end();
    });

    it("any member creates a project, readable by members and on the profile", async () => {
      const alice = await createUser("alice");
      const bob = await createUser("bob");

      const project = await createProject(alice);
      expect(project.owner.id).toBe(alice.id);
      expect(project.skills.map((s) => s.slug)).toEqual(["typescript"]);
      expect(project.bodyMarkdown).toContain("**Next.js**");
      expect(project.githubRepoUrl).toBe("https://github.com/allaboard-demo/bike-map");

      const read = await call(bob, "GET", `/projects/${project.id}`);
      expect(read.statusCode).toBe(200);
      expect((JSON.parse(read.payload) as ProjectResponse).item.title).toBe(project.title);

      // Public page (slice 5): readable without a session, no viewer fields.
      const anonymous = await call(null, "GET", `/projects/${project.id}`);
      expect(anonymous.statusCode).toBe(200);
      const publicItem = (JSON.parse(anonymous.payload) as ProjectResponse).item;
      expect(publicItem.title).toBe(project.title);
      expect(publicItem.viewerHasVoted).toBeUndefined();
      const badToken = await app.inject({
        method: "GET",
        url: `/projects/${project.id}`,
        headers: { authorization: "Bearer not-a-jwt" },
      });
      expect(badToken.statusCode).toBe(200);

      const profile = await call(null, "GET", `/users/${alice.id}/projects`);
      expect(profile.statusCode).toBe(200);
      const items = (JSON.parse(profile.payload) as UserProjectsResponse).items;
      expect(items.map((p) => p.id)).toEqual([project.id]);

      const linkOnly = await createProject(alice, { bodyMarkdown: "  ", skillIds: [] });
      expect(linkOnly.bodyMarkdown).toBeUndefined();
    });

    it("only the owner edits; owner or admin deletes", async () => {
      const owner = await createUser("owner");
      const other = await createUser("other");
      const admin = await createUser("admin", "admin");
      const project = await createProject(owner);

      const forbidden = await call(other, "PATCH", `/projects/${project.id}`, {
        title: "Taken over",
      });
      expect(forbidden.statusCode).toBe(403);

      const edited = await call(owner, "PATCH", `/projects/${project.id}`, {
        title: "Bike map v2",
        githubRepoUrl: null,
        skillIds: [],
      });
      expect(edited.statusCode).toBe(200);
      const item = (JSON.parse(edited.payload) as ProjectResponse).item;
      expect(item.title).toBe("Bike map v2");
      expect(item.githubRepoUrl).toBeUndefined();
      expect(item.skills).toEqual([]);
      expect(item.summary).toBe(project.summary);

      expect((await call(other, "DELETE", `/projects/${project.id}`)).statusCode).toBe(403);
      expect((await call(owner, "DELETE", `/projects/${project.id}`)).statusCode).toBe(204);
      expect((await call(owner, "GET", `/projects/${project.id}`)).statusCode).toBe(404);
      expect((await call(null, "GET", `/projects/${project.id}`)).statusCode).toBe(404);
      expect((await call(owner, "PATCH", `/projects/${project.id}`, { title: "Back" })).statusCode).toBe(404);
      const [row] = await db.select().from(projects).where(eq(projects.id, project.id));
      expect(row?.deletedAt).toBeInstanceOf(Date);

      const second = await createProject(owner);
      expect((await call(admin, "DELETE", `/projects/${second.id}`)).statusCode).toBe(204);
      const profile = await call(null, "GET", `/users/${owner.id}/projects`);
      expect((JSON.parse(profile.payload) as UserProjectsResponse).items).toEqual([]);
    });

    it("rejects a bad GitHub URL, unknown skills and flagged content", async () => {
      const user = await createUser("strict");
      const badUrl = await call(user, "POST", "/projects", {
        title: "Bad repo link",
        summary: "The repository link is not on GitHub.",
        githubRepoUrl: "https://gitlab.com/someone/repo",
      });
      expect(badUrl.statusCode).toBe(400);

      const unknownSkill = await call(user, "POST", "/projects", {
        title: "Unknown skill",
        summary: "This project links a skill that does not exist.",
        skillIds: [randomUUID()],
      });
      expect(unknownSkill.statusCode).toBe(404);

      const flagged = await call(user, "POST", "/projects", {
        title: "fuck this project",
        summary: "A summary long enough to pass the schema.",
      });
      expect(flagged.statusCode).toBe(422);
      expect(JSON.parse(flagged.payload)).toEqual({ error: "content_rejected" });
    });

    it("limits how many projects one member creates in a day", async () => {
      const user = await createUser("busy");
      for (let i = 0; i < PROJECTS_PER_DAY; i += 1) {
        await createProject(user, { title: `Project ${i} ${run}`, skillIds: [] });
      }
      const res = await call(user, "POST", "/projects", {
        title: "One too many",
        summary: "This one goes over the daily limit.",
      });
      expect(res.statusCode).toBe(429);
    });

    it("previews a README from GitHub and records the import on save", async () => {
      const user = await createUser("reader");
      github = {
        status: 200,
        body: {
          content: Buffer.from("# Bike map\n\n[Guide](docs/guide.md)").toString("base64"),
          encoding: "base64",
          path: "README.md",
          html_url: "https://github.com/acme/bike-map/blob/main/README.md",
          download_url: "https://raw.githubusercontent.com/acme/bike-map/main/README.md",
        },
      };
      const repo = encodeURIComponent("https://github.com/acme/bike-map");
      const preview = await call(user, "GET", `/projects/readme?repo=${repo}`);
      expect(preview.statusCode).toBe(200);
      const readme = JSON.parse(preview.payload) as ProjectReadmeResponse;
      expect(readme.markdown).toBe(
        "# Bike map\n\n[Guide](https://github.com/acme/bike-map/blob/main/docs/guide.md)",
      );

      const project = await createProject(user, {
        bodyMarkdown: readme.markdown,
        readmeImported: true,
      });
      expect(project.readmeImportedAt).toEqual(expect.any(String));

      const typed = await createProject(user, { title: `Typed ${run}` });
      expect(typed.readmeImportedAt).toBeUndefined();
    });

    it("maps README import failures", async () => {
      const user = await createUser("importer");
      const bad = await call(
        user,
        "GET",
        `/projects/readme?repo=${encodeURIComponent("https://gitlab.com/acme/x")}`,
      );
      expect(bad.statusCode).toBe(400);
      expect(JSON.parse(bad.payload)).toEqual({ error: "invalid_repo" });

      const repo = encodeURIComponent("https://github.com/acme/private");
      github = { status: 404 };
      const missing = await call(user, "GET", `/projects/readme?repo=${repo}`);
      expect(missing.statusCode).toBe(404);
      expect(JSON.parse(missing.payload)).toEqual({ error: "readme_not_found" });

      github = {
        status: 200,
        body: {
          content: Buffer.from("x".repeat(20_001)).toString("base64"),
          encoding: "base64",
          path: "README.md",
          html_url: "https://github.com/acme/private/blob/main/README.md",
          download_url: "https://raw.githubusercontent.com/acme/private/main/README.md",
        },
      };
      const large = await call(user, "GET", `/projects/readme?repo=${repo}`);
      expect(large.statusCode).toBe(422);
      expect(JSON.parse(large.payload)).toEqual({ error: "readme_too_large" });

      expect((await call(null, "GET", `/projects/readme?repo=${repo}`)).statusCode).toBe(401);
    });

    it("counts +1s: vote once, no self vote, withdraw, vote again", async () => {
      const owner = await createUser("voted");
      const bob = await createUser("voter-bob");
      const carol = await createUser("voter-carol");
      const project = await createProject(owner, { skillIds: [] });
      expect(project.voteCount).toBe(0);

      const self = await call(owner, "PUT", `/projects/${project.id}/vote`);
      expect(self.statusCode).toBe(400);
      expect(JSON.parse(self.payload)).toEqual({ error: "self_vote" });

      const first = await call(bob, "PUT", `/projects/${project.id}/vote`);
      expect(first.statusCode).toBe(200);
      expect(JSON.parse(first.payload) as ProjectVoteResponse).toEqual({
        voteCount: 1,
        viewerHasVoted: true,
        skillVouches: [],
        viewerVouchedSkillIds: [],
        viewerVoteMissingIds: [],
      });
      const again = await call(bob, "PUT", `/projects/${project.id}/vote`);
      expect((JSON.parse(again.payload) as ProjectVoteResponse).voteCount).toBe(1);
      await call(carol, "PUT", `/projects/${project.id}/vote`);

      const asBob = await call(bob, "GET", `/projects/${project.id}`);
      const item = (JSON.parse(asBob.payload) as ProjectResponse).item;
      expect(item.voteCount).toBe(2);
      expect(item.viewerHasVoted).toBe(true);
      const asOwner = await call(owner, "GET", `/projects/${project.id}`);
      expect((JSON.parse(asOwner.payload) as ProjectResponse).item.viewerHasVoted).toBe(false);

      const profile = await call(null, "GET", `/users/${owner.id}/projects`);
      const card = (JSON.parse(profile.payload) as UserProjectsResponse).items[0]!;
      expect(card.voteCount).toBe(2);
      expect(card.viewerHasVoted).toBeUndefined();

      expect((await call(bob, "DELETE", `/projects/${project.id}/vote`)).statusCode).toBe(204);
      const missing = await call(bob, "DELETE", `/projects/${project.id}/vote`);
      expect(missing.statusCode).toBe(404);
      expect(JSON.parse(missing.payload)).toEqual({ error: "vote_not_found" });

      const events = await db
        .select()
        .from(outboxEvents)
        .where(eq(outboxEvents.eventType, PROJECT_VOTE_CHANGED));
      const bobEvent = events.find(
        (e) => (e.payload as { voterId: string; projectId: string }).voterId === bob.id &&
          (e.payload as { projectId: string }).projectId === project.id,
      );
      expect(bobEvent?.payload).toMatchObject({ value: null, projectId: project.id });

      const back = await call(bob, "PUT", `/projects/${project.id}/vote`);
      expect(JSON.parse(back.payload)).toMatchObject({ voteCount: 2, viewerHasVoted: true });
      const [reopened] = await db
        .select()
        .from(outboxEvents)
        .where(
          and(
            eq(outboxEvents.eventType, PROJECT_VOTE_CHANGED),
            eq(outboxEvents.aggregateId, bobEvent!.aggregateId),
          ),
        );
      expect(reopened?.payload).toMatchObject({ value: 1 });
      expect(reopened?.processedAt).toBeNull();

      expect((await call(owner, "DELETE", `/projects/${project.id}`)).statusCode).toBe(204);
      expect((await call(carol, "PUT", `/projects/${project.id}/vote`)).statusCode).toBe(404);
    });

    it("limits +1 actions per member in a day", async () => {
      const [voter, owner] = await Promise.all([createUser("busy-voter"), createUser("busy-owner")]);
      // Direct inserts for all but the last +1s: 40 requests took over 5 s on a busy machine.
      const targets = await db
        .insert(projects)
        .values(
          Array.from({ length: PROJECT_VOTES_PER_DAY + 1 }, (_, i) => ({
            ownerId: owner.id,
            title: `Target ${i} ${run}`,
            summary: "A project to vote for.",
          })),
        )
        .returning({ id: projects.id });
      const given = targets.slice(0, PROJECT_VOTES_PER_DAY - 2);
      await db
        .insert(projectVotes)
        .values(given.map((target) => ({ projectId: target.id, voterId: voter.id })));
      const statuses = [];
      for (const target of targets.slice(given.length)) {
        statuses.push((await call(voter, "PUT", `/projects/${target.id}/vote`)).statusCode);
      }
      expect(statuses).toEqual([200, 200, 429]);
    });

    it("lists the hub by recent or most endorsed, filtered by skill, in pages", async () => {
      const slug = `hub-${run}`;
      const [skill] = await db
        .insert(skills)
        .values({ slug, label: `Hub ${run}`, active: false })
        .returning({ id: skills.id });
      const owner = await createUser("hub-owner");
      const voters = await Promise.all([0, 1].map((i) => createUser(`hub-voter-${i}`)));

      // Direct inserts: the hub needs more projects than the daily limit allows.
      const base = Date.now() - 60 * 60 * 1000;
      const inserted = [];
      for (let i = 0; i < PROJECTS_PAGE_SIZE + 2; i += 1) {
        const [row] = await db
          .insert(projects)
          .values({
            ownerId: owner.id,
            title: `Hub project ${i} ${run}`,
            summary: "A project listed in the hub.",
            createdAt: new Date(base + i * 1000),
          })
          .returning({ id: projects.id });
        await db.insert(projectSkills).values({ projectId: row!.id, skillId: skill!.id });
        inserted.push(row!.id);
      }
      const oldest = inserted[0]!;
      const second = inserted[1]!;
      const newest = inserted[inserted.length - 1]!;
      for (const voter of voters) {
        expect((await call(voter, "PUT", `/projects/${oldest}/vote`)).statusCode).toBe(200);
      }
      await call(voters[0]!, "PUT", `/projects/${second}/vote`);

      const recent = await call(owner, "GET", `/projects?skill=${slug}`);
      expect(recent.statusCode).toBe(200);
      const first = JSON.parse(recent.payload) as ProjectsResponse;
      expect(first.page).toBe(1);
      expect(first.hasMore).toBe(true);
      expect(first.items).toHaveLength(PROJECTS_PAGE_SIZE);
      expect(first.items[0]!.id).toBe(newest);

      const next = JSON.parse(
        (await call(owner, "GET", `/projects?skill=${slug}&page=2`)).payload,
      ) as ProjectsResponse;
      expect(next.items.map((p) => p.id)).toEqual([second, oldest]);
      expect(next.hasMore).toBe(false);

      const top = JSON.parse(
        (await call(owner, "GET", `/projects?skill=${skill!.id}&sort=top`)).payload,
      ) as ProjectsResponse;
      expect(top.items.slice(0, 3).map((p) => [p.id, p.voteCount])).toEqual([
        [oldest, 2],
        [second, 1],
        [newest, 0],
      ]);

      await call(owner, "DELETE", `/projects/${newest}`);
      const afterDelete = JSON.parse(
        (await call(owner, "GET", `/projects?skill=${slug}`)).payload,
      ) as ProjectsResponse;
      expect(afterDelete.items.some((p) => p.id === newest)).toBe(false);

      const unknown = JSON.parse(
        (await call(owner, "GET", "/projects?skill=no-such-skill")).payload,
      ) as ProjectsResponse;
      expect(unknown.items).toEqual([]);
      expect((await call(owner, "GET", "/projects?sort=random")).statusCode).toBe(400);
      expect((await call(null, "GET", "/projects")).statusCode).toBe(401);
    });

    it("+1 by skill: vouch, change, withdraw, and the profile line", async () => {
      const label = (name: string) => `${name} ${run}`;
      const [ts, sqlSkill, other] = await db
        .insert(skills)
        .values([
          { slug: `vouch-ts-${run}`, label: label("Vouch TS"), active: false },
          { slug: `vouch-sql-${run}`, label: label("Vouch SQL"), active: false },
          { slug: `vouch-other-${run}`, label: label("Vouch other"), active: false },
        ])
        .returning({ id: skills.id });
      const owner = await createUser("vouch-owner");
      const [ann, ben] = await Promise.all([createUser("vouch-ann"), createUser("vouch-ben")]);
      // Direct inserts: the API only accepts active skills on projects.
      const [project] = await db
        .insert(projects)
        .values({ ownerId: owner.id, title: `Vouched ${run}`, summary: "A project with skills." })
        .returning({ id: projects.id });
      await db.insert(projectSkills).values([
        { projectId: project!.id, skillId: ts!.id },
        { projectId: project!.id, skillId: sqlSkill!.id },
      ]);
      const url = `/projects/${project!.id}/vote`;

      const notOnProject = await call(ann, "PUT", url, { skillIds: [other!.id] });
      expect(notOnProject.statusCode).toBe(400);
      expect(JSON.parse(notOnProject.payload)).toEqual({ error: "skill_not_on_project" });

      const annVote = JSON.parse(
        (await call(ann, "PUT", url, { skillIds: [ts!.id, sqlSkill!.id] })).payload,
      ) as ProjectVoteResponse;
      expect(annVote.viewerVouchedSkillIds).toEqual([ts!.id, sqlSkill!.id].sort());
      const benVote = JSON.parse(
        (await call(ben, "PUT", url, { skillIds: [ts!.id] })).payload,
      ) as ProjectVoteResponse;
      const byId = (vouches: ProjectVoteResponse["skillVouches"]) =>
        Object.fromEntries(vouches.map((v) => [v.skillId, v.count]));
      expect(byId(benVote.skillVouches)).toEqual({ [ts!.id]: 2, [sqlSkill!.id]: 1 });

      // Without skillIds, an active +1 keeps its skills.
      const kept = JSON.parse((await call(ann, "PUT", url)).payload) as ProjectVoteResponse;
      expect(kept.viewerVouchedSkillIds).toHaveLength(2);

      const changed = JSON.parse(
        (await call(ann, "PUT", url, { skillIds: [] })).payload,
      ) as ProjectVoteResponse;
      expect(changed.viewerVouchedSkillIds).toEqual([]);
      expect(changed.voteCount).toBe(2);
      expect(byId(changed.skillVouches)).toEqual({ [ts!.id]: 1 });

      const page = JSON.parse(
        (await call(ben, "GET", `/projects/${project!.id}`)).payload,
      ) as ProjectResponse;
      expect(page.item.viewerVouchedSkillIds).toEqual([ts!.id]);
      expect(byId(page.item.skillVouches)).toEqual({ [ts!.id]: 1 });

      const profile = JSON.parse(
        (await call(null, "GET", `/users/${owner.id}/project-skill-vouches`)).payload,
      ) as UserProjectSkillVouchesResponse;
      expect(profile.items.map((i) => [i.skill.id, i.voters])).toEqual([[ts!.id, 1]]);

      // A skill removed from the project stops counting; its rows stay.
      await db.delete(projectSkills).where(eq(projectSkills.skillId, ts!.id));
      const removed = JSON.parse(
        (await call(ben, "GET", `/projects/${project!.id}`)).payload,
      ) as ProjectResponse;
      expect(removed.item.skillVouches).toEqual([]);
      expect(removed.item.viewerVouchedSkillIds).toEqual([]);
      const rows = await db.select().from(projectVoteSkills).where(eq(projectVoteSkills.skillId, ts!.id));
      expect(rows).toHaveLength(1);

      // Withdrawing takes the skills with it; a new +1 starts empty.
      await db.insert(projectSkills).values({ projectId: project!.id, skillId: ts!.id });
      expect((await call(ben, "DELETE", url)).statusCode).toBe(204);
      const again = JSON.parse((await call(ben, "PUT", url)).payload) as ProjectVoteResponse;
      expect(again.viewerVouchedSkillIds).toEqual([]);
      const event = await db
        .select()
        .from(outboxEvents)
        .where(eq(outboxEvents.eventType, PROJECT_VOTE_CHANGED));
      expect(
        event.some(
          (e) =>
            (e.payload as { voterId: string; skillIds?: string[] }).voterId === ann.id &&
            Array.isArray((e.payload as { skillIds?: string[] }).skillIds),
        ),
      ).toBe(true);

      expect((await call(owner, "GET", "/users/not-a-uuid/project-skill-vouches")).statusCode).toBe(404);
    });

    describe("looking for help (slice 8)", () => {
      async function ask(user: { id: string }, title: string, projectId?: string) {
        return call(user, "POST", "/help-requests", {
          title: `${title} ${run}`,
          ...(projectId ? { projectId } : {}),
        });
      }
      async function askOk(user: { id: string }, title: string, projectId?: string) {
        const res = await ask(user, title, projectId);
        expect(res.statusCode).toBe(201);
        return (JSON.parse(res.payload) as CreateHelpRequestResponse).item;
      }
      async function read(id: string) {
        const res = await call(null, "GET", `/projects/${id}`);
        expect(res.statusCode).toBe(200);
        return (JSON.parse(res.payload) as ProjectResponse).item;
      }

      it("only the owner links a request to a live project", async () => {
        const owner = await createUser("help-owner");
        const other = await createUser("help-other");
        const admin = await createUser("help-admin", "admin");
        const project = await createProject(owner);
        expect(project.lookingForHelp).toBe(false);

        for (const user of [other, admin]) {
          const refused = await ask(user, `Not mine ${user.id}`, project.id);
          expect(refused.statusCode).toBe(403);
          expect(JSON.parse(refused.payload)).toEqual({ error: "project_not_owned" });
        }
        const unknown = await ask(owner, "Unknown project", randomUUID());
        expect(unknown.statusCode).toBe(400);
        expect(JSON.parse(unknown.payload)).toEqual({ error: "invalid_project" });
        expect((await ask(owner, "Bad id", "not-a-uuid")).statusCode).toBe(400);

        const deleted = await createProject(owner);
        await call(owner, "DELETE", `/projects/${deleted.id}`);
        expect((await ask(owner, "Deleted project", deleted.id)).statusCode).toBe(400);

        const plain = await askOk(owner, "No project");
        expect(plain.project).toBeUndefined();
        const linked = await askOk(owner, "Review my map", project.id);
        expect(linked.project).toEqual({ id: project.id, title: project.title });

        // Neither an edit nor another project id moves the link.
        await call(owner, "PATCH", `/help-requests/${linked.id}`, {
          body: "More details.",
          projectId: null,
        });
        const detail = JSON.parse(
          (await call(null, "GET", `/help-requests/${linked.id}`)).payload,
        ) as HelpRequestDetailResponse;
        expect(detail.item.project).toEqual({ id: project.id, title: project.title });

        const feed = JSON.parse(
          (await call(null, "GET", `/feed?limit=50&q=${encodeURIComponent(`Review my map ${run}`)}`))
            .payload,
        ) as FeedResponse;
        expect(feed.items.map((item) => item.project?.id)).toEqual([project.id]);
      });

      it("stops when resolved, deleted, flagged or 30 days old", async () => {
        const owner = await createUser("help-states");
        const project = await createProject(owner);
        const first = await askOk(owner, "First call", project.id);

        const open = await read(project.id);
        expect(open.lookingForHelp).toBe(true);
        expect(open.helpRequests).toEqual([
          {
            id: first.id,
            title: `First call ${run}`,
            createdAt: first.createdAt,
            responsesCount: 0,
            urgent: false,
          },
        ]);

        await call(owner, "PATCH", `/help-requests/${first.id}`, { status: "resolved" });
        expect(await read(project.id)).toMatchObject({ lookingForHelp: false, helpRequests: [] });
        await call(owner, "PATCH", `/help-requests/${first.id}`, { status: "open" });
        expect((await read(project.id)).lookingForHelp).toBe(true);

        const setFirst = (values: Partial<typeof helpRequests.$inferInsert>) =>
          db.update(helpRequests).set(values).where(eq(helpRequests.id, first.id));
        await setFirst({ flaggedForModeration: true });
        expect((await read(project.id)).lookingForHelp).toBe(false);
        await setFirst({ flaggedForModeration: false });

        const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);
        await setFirst({ createdAt: daysAgo(29) });
        expect((await read(project.id)).lookingForHelp).toBe(true);
        await setFirst({ createdAt: daysAgo(31) });
        expect((await read(project.id)).lookingForHelp).toBe(false);

        // Another call starts it again; the page lists the 5 newest.
        for (let n = 0; n < 6; n += 1) await askOk(owner, `Call ${n}`, project.id);
        const many = await read(project.id);
        expect(many.helpRequests!.map((r) => r.title)).toEqual(
          [5, 4, 3, 2, 1].map((n) => `Call ${n} ${run}`),
        );

        await call(owner, "DELETE", `/help-requests/${many.helpRequests![0]!.id}`);
        expect((await read(project.id)).helpRequests![0]!.title).toBe(`Call 4 ${run}`);

        // Deleting the project keeps its requests, without the link.
        await call(owner, "DELETE", `/projects/${project.id}`);
        const kept = await call(null, "GET", `/help-requests/${first.id}`);
        expect(kept.statusCode).toBe(200);
        expect((JSON.parse(kept.payload) as HelpRequestDetailResponse).item.project).toBeUndefined();
      });

      it("filters the hub, with skill, sort and page", async () => {
        const slug = `help-hub-${run}`;
        const [skill] = await db
          .insert(skills)
          .values({ slug, label: `Help hub ${run}`, active: false })
          .returning({ id: skills.id });
        const owner = await createUser("help-hub");
        const voter = await createUser("help-hub-voter");
        const rows = await db
          .insert(projects)
          .values(
            [3, 2, 1].map((age) => ({
              ownerId: owner.id,
              title: `Hub ${age} ${run}`,
              summary: "A project in the help filter.",
              createdAt: new Date(Date.now() - age * 60_000),
            })),
          )
          .returning({ id: projects.id });
        const [oldest, quiet, newest] = rows.map((row) => row.id);
        await db
          .insert(projectSkills)
          .values(rows.map((row) => ({ projectId: row.id, skillId: skill!.id })));
        await askOk(owner, "Hub call A", oldest);
        await askOk(owner, "Hub call B", oldest);
        await askOk(owner, "Hub call C", newest);
        expect((await call(voter, "PUT", `/projects/${oldest}/vote`)).statusCode).toBe(200);

        const list = async (query: string) => {
          const res = await call(owner, "GET", `/projects?${query}`);
          expect(res.statusCode).toBe(200);
          return JSON.parse(res.payload) as ProjectsResponse;
        };
        const all = await list(`skill=${slug}`);
        expect(all.items.map((p) => [p.id, p.lookingForHelp])).toEqual([
          [newest, true],
          [quiet, false],
          [oldest, true],
        ]);
        expect(all.items[0]!.helpRequests).toBeUndefined();
        expect((await list(`skill=${slug}&help=1`)).items.map((p) => p.id)).toEqual([newest, oldest]);
        expect((await list(`skill=${slug}&help=1&sort=top`)).items.map((p) => p.id)).toEqual([
          oldest,
          newest,
        ]);
        expect((await list(`skill=${slug}&help=1&page=2`)).items).toEqual([]);
        const anySkill = await list("help=1");
        expect(anySkill.items.length).toBeGreaterThan(0);
        expect(anySkill.items.every((p) => p.lookingForHelp)).toBe(true);
        expect((await call(owner, "GET", "/projects?help=maybe")).statusCode).toBe(400);

        const profile = JSON.parse(
          (await call(null, "GET", `/users/${owner.id}/projects`)).payload,
        ) as UserProjectsResponse;
        expect(profile.items.filter((p) => p.lookingForHelp)).toHaveLength(2);
      });
    });
  },
);
