import { randomUUID } from "node:crypto";
import pg from "pg";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  ProjectReadmeResponse,
  ProjectResponse,
  UserProjectsResponse,
} from "@allaboard/types";
import { buildApp } from "../app";
import { defaultSeedSkills, seedSkills, seedUsers } from "../db/seed";
import { projects, skills, users } from "../db/schema";
import { ensureMigrated } from "../test/ensure-migrated.js";
import { PROJECTS_PER_DAY } from "./projects";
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

      const anonymous = await call(null, "GET", `/projects/${project.id}`);
      expect(anonymous.statusCode).toBe(401);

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
  },
);
