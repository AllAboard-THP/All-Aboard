import { randomInt, randomUUID } from "node:crypto";
import pg from "pg";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type {
  AdminProjectReportsResponse,
  GithubAccountResponse,
  ProjectResponse,
  ProjectsResponse,
  PublicUserResponse,
  UserProjectsResponse,
} from "@allaboard/types";
import { buildApp } from "../app";
import {
  githubAccounts,
  projectRepoProofs,
  projectReports,
  projectRepositories,
  projects,
  users,
} from "../db/schema";
import { createGithubClient, getGithubConfig } from "../lib/github-api";
import { RECHECK_AFTER_MS, runDueRepositoryChecks } from "../services/project-repo-check";
import { ensureMigrated } from "../test/ensure-migrated.js";
import { createFakeGithub } from "../test/fake-github.js";
import { hubOfProject } from "../test/hub-of-project.js";
import { REPO_CHECKS_PER_HOUR } from "./github-account";

type User = { id: string };

describe.skipIf(!process.env.DATABASE_URL)("verified repositories (database)", () => {
  let pool: pg.Pool;
  let db: ReturnType<typeof drizzle>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  const github = createFakeGithub();
  const run = randomUUID().slice(0, 8);
  /** The database outlives a run: ids and names must not come back. */
  let nextId = randomInt(1_000_000_000, 2_000_000_000) * 1000;
  const newId = () => (nextId += 1);

  async function createUser(name: string, role: "student" | "admin" = "student") {
    const [row] = await db
      .insert(users)
      .values({
        email: `github-${name}-${run}@test.local`,
        passwordHash: null,
        role,
        fullName: `${name} ${run}`,
      })
      .returning({ id: users.id });
    return row!;
  }
  /** A member and their GitHub account, not connected yet. */
  async function createMember(name: string) {
    const user = await createUser(name);
    const githubId = newId();
    github.accounts.set(githubId, `${name}-${run}`);
    return { ...user, githubId, login: `${name}-${run}` };
  }
  type Member = Awaited<ReturnType<typeof createMember>>;

  async function createProject(owner: User, fullName: string) {
    const [row] = await db
      .insert(projects)
      .values({
        ownerId: owner.id,
        title: `Bike map ${run}`,
        summary: "A map of bike lanes.",
        githubRepoUrl: `https://github.com/${fullName}`,
      })
      .returning({ id: projects.id });
    return row!.id;
  }
  function repo(owner: Member, name: string, more: Record<string, unknown> = {}) {
    return github.addRepo({
      id: newId(),
      fullName: `${owner.login}/${name}`,
      ownerId: owner.githubId,
      ...more,
    });
  }

  const call = (
    user: User | null,
    method: "GET" | "POST" | "PATCH" | "DELETE",
    url: string,
    payload?: Record<string, unknown>,
  ) =>
    app.inject({
      method,
      url,
      headers: user ? { authorization: `Bearer ${app.jwt.sign({ sub: user.id })}` } : {},
      ...(payload ? { payload } : {}),
    });

  async function expectError(res: Awaited<ReturnType<typeof call>>, status: number, error: string) {
    expect([res.statusCode, JSON.parse(res.payload)]).toEqual([status, { error }]);
  }

  async function leave(user: User, returnTo = "/projects/x") {
    const res = await call(
      user,
      "GET",
      `/me/github/connect?returnTo=${encodeURIComponent(returnTo)}`,
    );
    expect(res.statusCode).toBe(302);
    const url = String(res.headers.location);
    return { url, state: new URL(url).searchParams.get("state")! };
  }
  async function comeBack(user: User | null, query: Record<string, string>) {
    const res = await call(user, "GET", `/me/github/callback?${new URLSearchParams(query)}`);
    expect(res.statusCode).toBe(302);
    return String(res.headers.location);
  }
  async function connect(member: Member, githubId = member.githubId) {
    const { url, state } = await leave(member);
    return comeBack(member, { state, code: github.accept(url, githubId) });
  }

  const account = async (user: User) =>
    JSON.parse((await call(user, "GET", "/me/github")).payload) as GithubAccountResponse;
  async function read(viewer: User | null, id: string) {
    return (JSON.parse((await call(viewer, "GET", `/projects/${id}`)).payload) as ProjectResponse)
      .item;
  }
  /** The background job, for these projects only. */
  const work = (...ids: string[]) =>
    runDueRepositoryChecks(db, createGithubClient(getGithubConfig()!, github.fetch), {
      onlyProjects: ids,
      limit: 50,
    });
  const makeDue = (id: string) =>
    db
      .update(projectRepositories)
      .set({ nextCheckAt: new Date(Date.now() - 1000) })
      .where(eq(projectRepositories.projectId, id));
  async function workAgain(id: string) {
    await makeDue(id);
    return work(id);
  }
  /** The last check, and the next one, happen a day earlier. */
  async function aDayPasses(id: string) {
    const [row] = await db
      .select()
      .from(projectRepositories)
      .where(eq(projectRepositories.projectId, id));
    const earlier = (date: Date) => new Date(date.getTime() - RECHECK_AFTER_MS);
    await db
      .update(projectRepositories)
      .set({ checkedAt: earlier(row!.checkedAt!), nextCheckAt: earlier(row!.nextCheckAt) })
      .where(eq(projectRepositories.projectId, id));
    for (const proof of await db
      .select()
      .from(projectRepoProofs)
      .where(eq(projectRepoProofs.projectId, id))) {
      await db
        .update(projectRepoProofs)
        .set({ checkedAt: earlier(proof.checkedAt) })
        .where(and(eq(projectRepoProofs.projectId, id), eq(projectRepoProofs.userId, proof.userId)));
    }
  }
  /** Days before the next check. */
  async function nextCheck(id: string) {
    const [row] = await db
      .select()
      .from(projectRepositories)
      .where(eq(projectRepositories.projectId, id));
    return Math.round((row!.nextCheckAt.getTime() - Date.now()) / 36e5) / 24;
  }

  function configure(on = true) {
    const values = {
      ...github.env,
      OAUTH_GITHUB_CALLBACK_URL: "https://web.test/api/me/github/callback",
      WEB_APP_URL: "https://web.test",
    };
    for (const [name, value] of Object.entries(values)) vi.stubEnv(name, on ? value : "");
  }

  beforeAll(async () => {
    configure();
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    db = drizzle(pool);
    await ensureMigrated(process.env.DATABASE_URL!);
    app = await buildApp({
      pool,
      evaluateModeration: async () => true,
      githubFetch: github.fetch,
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    github.setDown(null);
    configure();
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
    vi.unstubAllEnvs();
  });

  describe("connecting", () => {
    it("keeps the id and the user name, and no access", async () => {
      const alice = await createMember("alice");
      const logs = (["log", "warn", "error"] as const).map((level) =>
        vi.spyOn(console, level).mockImplementation(() => undefined),
      );
      expect(await account(alice)).toEqual({ configured: true, account: null });
      expect(await connect(alice)).toBe("https://web.test/projects/x?github=linked");
      expect((await account(alice)).account).toMatchObject({
        login: alice.login,
        showOnProfile: false,
      });
      // The authorisation is gone on GitHub, and the token is nowhere here.
      expect(github.tokens.size).toBe(0);
      const [row] = await db
        .select()
        .from(githubAccounts)
        .where(eq(githubAccounts.userId, alice.id));
      expect(JSON.stringify(row)).not.toContain("gho_");
      expect(JSON.stringify(logs.map((log) => log.mock.calls))).not.toContain("gho_");
    });

    it("only links the session that asked", async () => {
      const alice = await createMember("asked");
      const mallory = await createMember("mallory");
      const { url, state } = await leave(mallory);
      const code = github.accept(url, mallory.githubId);
      // Mallory sends Alice her own link: Alice would show Mallory's account.
      expect(await comeBack(alice, { state, code })).toContain("github=failed");
      expect(await comeBack(null, { state, code })).toContain("github=failed");
      expect(await comeBack(alice, { state: `${state}x`, code })).toBe(
        "https://web.test/profile?github=failed",
      );
      expect((await account(alice)).account).toBeNull();
      expect((await call(null, "GET", "/me/github/connect")).statusCode).toBe(401);
    });

    it("says it when the person refuses, or GitHub does", async () => {
      const alice = await createMember("refused");
      const { url, state } = await leave(alice);
      expect(await comeBack(alice, { state, error: "access_denied" })).toContain("github=denied");
      expect(await comeBack(alice, { state, code: "made-up" })).toContain("github=failed");
      const code = github.accept(url, alice.githubId);
      github.setDown(503);
      expect(await comeBack(alice, { state, code })).toContain("github=failed");
      expect((await account(alice)).account).toBeNull();
    });

    it("one member per GitHub account, one GitHub account per member", async () => {
      const alice = await createMember("one");
      const bob = await createMember("two");
      const other = newId();
      github.accounts.set(other, `other-${run}`);
      await connect(alice);
      await connect(bob);
      expect(await connect(bob, alice.githubId)).toContain("github=already_linked");
      expect((await account(bob)).account?.login).toBe(bob.login);
      // Again with the same one: the user name follows.
      github.accounts.set(alice.githubId, `renamed-${run}`);
      expect(await connect(alice)).toContain("github=linked");
      expect((await account(alice)).account?.login).toBe(`renamed-${run}`);
      // With another one: it replaces the first, and its proofs go.
      const projectId = await createProject(bob, repo(bob, "map").fullName);
      await work(projectId);
      expect((await read(null, projectId)).repoProof?.kind).toBe("owner");
      expect(await connect(bob, other)).toContain("github=linked");
      expect((await read(null, projectId)).repoProof).toBeUndefined();
    });

    it("shows the account on the profile only when the member says so", async () => {
      const alice = await createMember("shown");
      const profile = async () =>
        (JSON.parse((await call(null, "GET", `/users/${alice.id}`)).payload) as PublicUserResponse)
          .profile.githubLogin;
      await expectError(
        await call(alice, "PATCH", "/me/github", { showOnProfile: true }),
        404,
        "github_not_linked",
      );
      await connect(alice);
      expect(await profile()).toBeUndefined();
      await expectError(await call(alice, "PATCH", "/me/github", { login: "x" }), 400, "invalid_body");
      const res = await call(alice, "PATCH", "/me/github", { showOnProfile: true });
      expect((JSON.parse(res.payload) as GithubAccountResponse).account?.showOnProfile).toBe(true);
      expect(await profile()).toBe(alice.login);
    });
  });

  describe("badges", () => {
    it("the owner of the repository gets one, everywhere, with what GitHub says", async () => {
      const alice = await createMember("proud");
      const bob = await createUser("reader");
      const { fullName } = repo(alice, "bike-map", {
        language: "TypeScript",
        license: "MIT",
        pushedAt: "2026-12-20T10:00:00Z",
      });
      const id = await createProject(alice, fullName);
      expect((await read(alice, id)).repoCheck).toEqual({ status: "not_connected" });
      await connect(alice);
      expect((await read(alice, id)).repoCheck).toEqual({ status: "pending" });
      await work(id);

      const seen = await read(bob, id);
      expect(seen.repoProof).toEqual({ kind: "owner", verifiedAt: expect.any(String) });
      expect(seen.repository).toEqual({
        fullName,
        language: "TypeScript",
        license: "MIT",
        lastActivityAt: "2026-12-20T10:00:00.000Z",
      });
      // The rest is between the owner and GitHub.
      expect(seen.repoCheck).toBeUndefined();
      expect((await read(alice, id)).repoCheck).toEqual({ status: "verified" });
      const hub = JSON.parse(
        (await call(bob, "GET", await hubOfProject(db, id))).payload,
      ) as ProjectsResponse;
      expect(hub.items.find((one) => one.id === id)?.repoProof?.kind).toBe("owner");
      const card = await call(null, "GET", `/users/${alice.id}/projects`);
      expect((JSON.parse(card.payload) as UserProjectsResponse).items[0]?.repoProof?.kind).toBe(
        "owner",
      );
      expect(await nextCheck(id)).toBe(7);

      const admin = await createUser("admin", "admin");
      await db.insert(projectReports).values({
        projectId: id,
        reporterId: bob.id,
        reason: "not_theirs",
        snapshotTitle: "Bike map",
        snapshotSummary: "A map of bike lanes.",
      });
      const reports = JSON.parse(
        (await call(admin, "GET", "/admin/project-reports")).payload,
      ) as AdminProjectReportsResponse;
      expect(reports.items.find((one) => one.project.id === id)?.project.repoProof?.kind).toBe(
        "owner",
      );
    });

    it("commits in someone else's repository, or in a fork, are a contribution", async () => {
      const carol = await createMember("host");
      const bob = await createMember("guest");
      const dan = await createMember("copy");
      const shared = repo(carol, "group", { commits: { [bob.login]: 12, [carol.login]: 30 } });
      const single = repo(carol, "one", { commits: { [bob.login]: 1 } });
      const fork = repo(bob, "react", { forkOf: "facebook/react", commits: { [bob.login]: 2 } });
      const plainFork = repo(dan, "react", { forkOf: "facebook/react" });
      const empty = repo(carol, "empty", { empty: true });
      const ids = {
        shared: await createProject(bob, shared.fullName),
        single: await createProject(bob, single.fullName),
        fork: await createProject(bob, fork.fullName),
        plainFork: await createProject(dan, plainFork.fullName),
        stranger: await createProject(dan, shared.fullName),
        empty: await createProject(dan, empty.fullName),
        missing: await createProject(dan, `${dan.login}/private`),
      };
      await connect(bob);
      await connect(dan);
      await work(...Object.values(ids));

      const proof = async (id: string) => {
        const { repoProof } = await read(null, id);
        return repoProof && [repoProof.kind, repoProof.commitCount];
      };
      expect(await proof(ids.shared)).toEqual(["contributor", 12]);
      expect(await proof(ids.single)).toEqual(["contributor", 1]);
      expect(await proof(ids.fork)).toEqual(["contributor", 2]);
      expect((await read(null, ids.fork)).repository?.forkOf).toBe("facebook/react");
      for (const [id, reason] of [
        [ids.plainFork, "fork_without_commits"],
        [ids.stranger, "no_commits"],
        [ids.empty, "no_commits"],
        [ids.missing, "repository_missing"],
      ] as const) {
        const item = await read(dan, id);
        expect([item.repoProof, item.repoCheck]).toEqual([undefined, { status: "none", reason }]);
      }
      // Repository information does not depend on the badge.
      expect((await read(null, ids.stranger)).repository?.fullName).toBe(shared.fullName);
      expect((await read(null, ids.missing)).repository).toBeUndefined();
    });

    it("goes at the second failure in a row, a day after the first", async () => {
      const alice = await createMember("private");
      const kept = repo(alice, "map", { language: "Ruby" });
      const id = await createProject(alice, kept.fullName);
      await connect(alice);
      await work(id);

      github.removeRepo(kept.fullName);
      await workAgain(id);
      const first = await read(alice, id);
      expect(first.repoProof?.kind).toBe("owner");
      expect(first.repository?.language).toBe("Ruby");
      expect(first.repoCheck).toEqual({ status: "failing", reason: "repository_missing" });
      expect(await nextCheck(id)).toBe(1);

      // Back in time: as if nothing had happened.
      github.addRepo(kept);
      await workAgain(id);
      expect((await read(alice, id)).repoCheck).toEqual({ status: "verified" });

      github.removeRepo(kept.fullName);
      await workAgain(id);
      await aDayPasses(id);
      await work(id);
      const second = await read(alice, id);
      expect([second.repoProof, second.repository]).toEqual([undefined, undefined]);
      expect(second.repoCheck).toEqual({ status: "none", reason: "repository_missing" });
      expect(await nextCheck(id)).toBe(7);
    });

    it("says nothing when GitHub does not answer", async () => {
      const alice = await createMember("patient");
      const id = await createProject(alice, repo(alice, "map").fullName);
      await connect(alice);
      await work(id);
      for (const status of [500, 403]) {
        github.setDown(status);
        await makeDue(id);
        expect((await work(id)).rateLimited).toBe(status === 403);
        expect((await read(alice, id)).repoCheck).toEqual({ status: "verified" });
        // An hour later, not a week.
        expect(await nextCheck(id)).toBeLessThan(0.05);
      }
    });

    it("another repository at the same address does not inherit the badge", async () => {
      const alice = await createMember("jacked");
      const mallory = await createMember("squatter");
      const { fullName } = repo(alice, "map");
      const id = await createProject(alice, fullName);
      await connect(alice);
      await work(id);
      github.addRepo({ id: newId(), fullName, ownerId: mallory.githubId });
      await workAgain(id);
      // At once: no second chance for a different repository.
      expect((await read(null, id)).repoProof).toBeUndefined();
    });

    it("a renamed repository keeps its badge, and the link follows", async () => {
      const alice = await createMember("mover");
      const before = repo(alice, "old-name");
      const id = await createProject(alice, before.fullName);
      await connect(alice);
      await work(id);
      const { verifiedAt } = (await read(null, id)).repoProof!;
      github.addRepo({ ...before, fullName: `${alice.login}/new-name` }, before.fullName);
      await workAgain(id);
      const item = await read(null, id);
      expect(item.githubRepoUrl).toBe(`https://github.com/${alice.login}/new-name`);
      expect(item.repoProof).toEqual({ kind: "owner", verifiedAt });
    });

    it("changing the repository starts over, saving the same one does not", async () => {
      const alice = await createMember("changer");
      const first = repo(alice, "first");
      const second = repo(alice, "second");
      const id = await createProject(alice, first.fullName);
      await connect(alice);
      await work(id);
      const patch = (fullName: string) =>
        call(alice, "PATCH", `/projects/${id}`, {
          githubRepoUrl: `https://github.com/${fullName}`,
        });
      await patch(first.fullName);
      expect((await read(null, id)).repoProof).toBeDefined();
      await patch(second.fullName);
      const item = await read(alice, id);
      expect([item.repoProof, item.repository]).toEqual([undefined, undefined]);
      expect(item.repoCheck).toEqual({ status: "pending" });
      await work(id);
      expect((await read(null, id)).repository?.fullName).toBe(second.fullName);
    });

    it("disconnecting removes every badge at once", async () => {
      const alice = await createMember("leaver");
      const ids = [
        await createProject(alice, repo(alice, "a").fullName),
        await createProject(alice, repo(alice, "b").fullName),
      ];
      await connect(alice);
      await work(...ids);
      expect((await call(alice, "DELETE", "/me/github")).statusCode).toBe(204);
      for (const id of ids) {
        const item = await read(alice, id);
        expect([item.repoProof, item.repoCheck]).toEqual([undefined, { status: "not_connected" }]);
      }
      const rows = await db
        .select()
        .from(projectRepoProofs)
        .where(eq(projectRepoProofs.userId, alice.id));
      expect(rows).toEqual([]);
      // Free for someone else, and nothing to disconnect twice.
      expect((await call(alice, "DELETE", "/me/github")).statusCode).toBe(204);
    });
  });

  it("checks the projects of who just connected before the others", async () => {
    const alice = await createMember("late");
    const bob = await createMember("early");
    const waiting = await createProject(bob, repo(bob, "map").fullName);
    await db
      .update(projects)
      .set({ createdAt: new Date("2020-01-01") })
      .where(eq(projects.id, waiting));
    const id = await createProject(alice, repo(alice, "map").fullName);
    await connect(alice);
    await runDueRepositoryChecks(db, createGithubClient(getGithubConfig()!, github.fetch), {
      onlyProjects: [waiting, id],
      limit: 1,
    });
    expect((await read(null, id)).repoProof?.kind).toBe("owner");
    expect((await read(null, waiting)).repository).toBeUndefined();
  });

  describe("co-contributors", () => {
    const invite = async (owner: User, id: string, member: User) =>
      expect(
        (await call(owner, "POST", `/projects/${id}/contributors`, { userId: member.id })).statusCode,
      ).toBe(201);
    const answer = (member: User, id: string, status: "accepted" | "left") =>
      call(member, "PATCH", `/projects/${id}/contributors/me`, { status });
    async function join(owner: User, id: string, member: User) {
      await invite(owner, id, member);
      const res = await answer(member, id, "accepted");
      expect(res.statusCode).toBe(200);
      return (JSON.parse(res.payload) as ProjectResponse).item;
    }
    /** What everyone sees: the owner's badge, then each co-contributor's. */
    async function proofs(id: string) {
      const item = await read(null, id);
      return [item.repoProof, ...item.contributors.map((one) => one.repoProof)].map(
        (proof) => proof && [proof.kind, ...(proof.commitCount ? [proof.commitCount] : [])],
      );
    }
    const storedFor = (user: User) =>
      db.select().from(projectRepoProofs).where(eq(projectRepoProofs.userId, user.id));

    it("each has their own proof, and only they read why there is none", async () => {
      const alice = await createMember("lead");
      const bob = await createMember("coder");
      const carol = await createMember("designer");
      const dan = await createMember("absent");
      const shared = repo(alice, "team", { commits: { [bob.login]: 12 } });
      const id = await createProject(alice, shared.fullName);
      for (const member of [bob, carol, dan]) await join(alice, id, member);
      for (const member of [alice, bob, carol]) await connect(member);
      await work(id);

      expect(await proofs(id)).toEqual([["owner"], ["contributor", 12], undefined, undefined]);
      expect((await read(bob, id)).repoCheck).toEqual({ status: "verified" });
      expect((await read(carol, id)).repoCheck).toEqual({ status: "none", reason: "no_commits" });
      expect((await read(dan, id)).repoCheck).toEqual({ status: "not_connected" });
      // Nobody else learns it, the owner included.
      expect(JSON.stringify((await read(alice, id)).contributors)).not.toContain("no_commits");
      expect((await read(await createUser("visitor"), id)).repoCheck).toBeUndefined();
      // Lists too. Not the hub: the other suites fill its first page meanwhile.
      const card = await call(null, "GET", `/users/${alice.id}/projects`);
      const [listed] = (JSON.parse(card.payload) as UserProjectsResponse).items;
      expect(listed?.contributors[0]?.repoProof).toMatchObject({
        kind: "contributor",
        commitCount: 12,
      });
    });

    it("a repository on a co-contributor's account does not verify the owner", async () => {
      const alice = await createMember("borrower");
      const bob = await createMember("lender");
      const shared = repo(bob, "team");
      const id = await createProject(alice, shared.fullName);
      await join(alice, id, bob);
      await connect(alice);
      await connect(bob);
      await work(id);
      expect(await proofs(id)).toEqual([undefined, ["owner"]]);
      expect((await read(alice, id)).repoCheck).toEqual({ status: "none", reason: "no_commits" });
    });

    it("connecting, or accepting once connected, puts the project first", async () => {
      const alice = await createMember("inviter");
      const bob = await createMember("connected");
      const carol = await createMember("later");
      const shared = repo(alice, "team", { commits: { [bob.login]: 2, [carol.login]: 5 } });
      const id = await createProject(alice, shared.fullName);
      await connect(bob);
      await work(id);
      expect(await nextCheck(id)).toBe(7);
      await invite(alice, id, bob);
      await work(id);
      // Invited is not on the team yet.
      expect(await storedFor(bob)).toEqual([]);
      const joined = await answer(bob, id, "accepted");
      expect((JSON.parse(joined.payload) as ProjectResponse).item.repoCheck).toEqual({
        status: "pending",
      });
      await work(id);
      expect(await proofs(id)).toEqual([undefined, ["contributor", 2]]);

      // Without a GitHub account, joining changes nothing to check.
      expect((await join(alice, id, carol)).repoCheck).toEqual({ status: "not_connected" });
      expect(await nextCheck(id)).toBe(7);
      await connect(carol);
      await work(id);
      expect(await proofs(id)).toEqual([undefined, ["contributor", 2], ["contributor", 5]]);
    });

    it("leaving, being removed or disconnecting takes the proof away", async () => {
      const alice = await createMember("stays");
      const bob = await createMember("leaves");
      const carol = await createMember("removed");
      const dan = await createMember("disconnects");
      const commits = { [bob.login]: 1, [carol.login]: 1, [dan.login]: 1 };
      const id = await createProject(alice, repo(alice, "team", { commits }).fullName);
      const own = await createProject(bob, repo(bob, "own").fullName);
      for (const member of [bob, carol, dan]) {
        await join(alice, id, member);
        await connect(member);
      }
      await work(id, own);
      expect((await answer(bob, id, "left")).statusCode).toBe(200);
      const removed = await call(alice, "DELETE", `/projects/${id}/contributors/${carol.id}`);
      expect(removed.statusCode).toBe(204);
      await call(dan, "DELETE", "/me/github");
      // Bob keeps the one of his own project.
      expect((await storedFor(bob)).map((one) => one.projectId)).toEqual([own]);
      expect([await storedFor(carol), await storedFor(dan)]).toEqual([[], []]);
      expect((await read(bob, id)).repoCheck).toBeUndefined();
      await workAgain(id);
      expect((await storedFor(bob)).map((one) => one.projectId)).toEqual([own]);
    });

    it("who left while GitHub was answering gets nothing, who joined is not forgotten", async () => {
      const alice = await createMember("slow");
      const bob = await createMember("gone");
      const carol = await createMember("new");
      const shared = repo(alice, "team", { commits: { [bob.login]: 3, [carol.login]: 4 } });
      const id = await createProject(alice, shared.fullName);
      await join(alice, id, bob);
      await connect(bob);
      await connect(carol);
      await invite(alice, id, carol);
      let changed = false;
      const client = createGithubClient(getGithubConfig()!, async (url, init) => {
        const response = await github.fetch(url, init);
        if (url.includes("/commits") && !changed) {
          changed = true;
          expect((await answer(bob, id, "left")).statusCode).toBe(200);
          expect((await answer(carol, id, "accepted")).statusCode).toBe(200);
        }
        return response;
      });
      await runDueRepositoryChecks(db, client, { onlyProjects: [id] });
      expect(changed).toBe(true);
      expect(await storedFor(bob)).toEqual([]);
      await work(id);
      expect(await proofs(id)).toEqual([undefined, ["contributor", 4]]);
    });

    it("someone joining does not cost a failing badge its day", async () => {
      const alice = await createMember("unlucky");
      const bob = await createMember("joins");
      const shared = repo(alice, "team", { commits: { [bob.login]: 3 } });
      const id = await createProject(alice, shared.fullName);
      await connect(alice);
      await work(id);
      // The repository moves to another account.
      const moved = { ...shared, ownerId: bob.githubId };
      github.addRepo(moved);
      await workAgain(id);
      expect((await read(alice, id)).repoCheck?.status).toBe("failing");
      await join(alice, id, bob);
      await connect(bob);
      await work(id);
      expect(await proofs(id)).toEqual([["owner"], ["owner"]]);
      expect(await nextCheck(id)).toBe(1);
      await aDayPasses(id);
      await work(id);
      expect(await proofs(id)).toEqual([undefined, ["owner"]]);
      expect(await nextCheck(id)).toBe(7);
    });

    it("a co-contributor can check again, someone who left cannot", async () => {
      const alice = await createMember("boss");
      const bob = await createMember("checker");
      const shared = repo(alice, "team", { commits: { [bob.login]: 3 } });
      const id = await createProject(alice, shared.fullName);
      await invite(alice, id, bob);
      const check = () => call(bob, "POST", `/projects/${id}/repository/check`);
      await expectError(await check(), 403, "forbidden");
      await answer(bob, id, "accepted");
      await connect(bob);
      const { item } = JSON.parse((await check()).payload) as ProjectResponse;
      expect(item.contributors[0]?.repoProof).toMatchObject({ kind: "contributor", commitCount: 3 });
      expect(item.repoCheck).toEqual({ status: "verified" });
      await answer(bob, id, "left");
      await expectError(await check(), 403, "forbidden");
    });
  });

  it("the owner checks again, within a limit", async () => {
    const alice = await createMember("eager");
    const bob = await createUser("curious");
    const shared = repo(alice, "map");
    const id = await createProject(alice, shared.fullName);
    const none = await createProject(alice, shared.fullName);
    await db.update(projects).set({ githubRepoUrl: null }).where(eq(projects.id, none));
    await connect(alice);
    const check = (user: User | null, projectId = id) =>
      call(user, "POST", `/projects/${projectId}/repository/check`);

    expect((await check(null)).statusCode).toBe(401);
    await expectError(await check(bob), 403, "forbidden");
    await expectError(await check(alice, randomUUID()), 404, "project_not_found");
    const res = await check(alice);
    expect((JSON.parse(res.payload) as ProjectResponse).item).toMatchObject({
      repoProof: { kind: "owner" },
      repoCheck: { status: "verified" },
    });
    await expectError(await check(alice, none), 404, "repository_not_linked");
    github.setDown(500);
    await expectError(await check(alice), 502, "github_unavailable");
    github.setDown(null);
    // Two clicks in a row are not two failed checks a day apart.
    github.removeRepo(shared.fullName);
    for (let i = 0; i < 2; i += 1) {
      const { item } = JSON.parse((await check(alice)).payload) as ProjectResponse;
      expect([item.repoProof?.kind, item.repoCheck?.status]).toEqual(["owner", "failing"]);
    }
    expect(await nextCheck(id)).toBe(1);
    for (let i = 5; i < REPO_CHECKS_PER_HOUR; i += 1) await check(alice);
    await expectError(await check(alice), 429, "rate_limited");
  });

  it("is hidden without its settings", async () => {
    const alice = await createMember("off");
    const id = await createProject(alice, repo(alice, "map").fullName);
    await connect(alice);
    await work(id);
    await call(alice, "PATCH", "/me/github", { showOnProfile: true });
    configure(false);
    expect((await account(alice)).configured).toBe(false);
    const item = await read(alice, id);
    expect([item.repoProof, item.repository, item.repoCheck]).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    const profile = JSON.parse(
      (await call(null, "GET", `/users/${alice.id}`)).payload,
    ) as PublicUserResponse;
    expect(profile.profile.githubLogin).toBeUndefined();
    await expectError(await call(alice, "GET", "/me/github/connect"), 503, "github_not_configured");
    await expectError(
      await call(alice, "POST", `/projects/${id}/repository/check`),
      503,
      "github_not_configured",
    );
    // The member can still take their account back.
    expect((await call(alice, "DELETE", "/me/github")).statusCode).toBe(204);
  });
});
