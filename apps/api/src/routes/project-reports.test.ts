import { randomUUID } from "node:crypto";
import pg from "pg";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type {
  AdminDashboardResponse,
  AdminProjectReport,
  AdminProjectReportsResponse,
  CreateProjectReportResponse,
  ProjectResponse,
  ProjectsResponse,
  UpdateAdminProjectReportResponse,
  UserProjectsResponse,
} from "@allaboard/types";
import { buildApp } from "../app";
import { denylistPatterns, projectContributors, projectReports, projects, users } from "../db/schema";
import { ensureMigrated } from "../test/ensure-migrated.js";
import { PROJECT_REPORTS_PER_DAY } from "./project-reports";

type User = { id: string };

describe.skipIf(!process.env.DATABASE_URL)("demo link and project reports (database)", () => {
  let pool: pg.Pool;
  let db: ReturnType<typeof drizzle>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let admin: User;
  const run = randomUUID().slice(0, 8);
  /** On the denylist for this run: what the moderation refuses. */
  const denied = `denied${run}`;
  const demoUrl = `https://bike-map-${run}.example.org/`;

  /** Without a password: nobody signs in here. */
  async function createUser(name: string, role: "student" | "admin" = "student") {
    const [row] = await db
      .insert(users)
      .values({
        email: `report-${name}-${run}@test.local`,
        passwordHash: null,
        role,
        fullName: `${name} ${run}`,
      })
      .returning({ id: users.id });
    return row!;
  }

  async function createProject(owner: User, title = "Bike map") {
    const [row] = await db
      .insert(projects)
      .values({
        ownerId: owner.id,
        title: `${title} ${run}`,
        summary: "A map of bike lanes.",
        demoUrl,
      })
      .returning({ id: projects.id });
    return row!.id;
  }

  async function call(
    user: User | null,
    method: "GET" | "POST" | "PATCH" | "DELETE",
    url: string,
    payload?: Record<string, unknown>,
  ) {
    // The dashboard reads the role from the session, the reports from the database.
    const claims = user ? { sub: user.id, ...(user === admin ? { role: "admin" } : {}) } : null;
    return app.inject({
      method,
      url,
      headers: claims ? { authorization: `Bearer ${app.jwt.sign(claims)}` } : {},
      ...(payload ? { payload } : {}),
    });
  }

  async function expectError(res: Awaited<ReturnType<typeof call>>, status: number, error: string) {
    expect([res.statusCode, JSON.parse(res.payload)]).toEqual([status, { error }]);
  }

  const report = (user: User | null, projectId: string, body: Record<string, unknown> = {}) =>
    call(user, "POST", `/projects/${projectId}/reports`, { reason: "spam", ...body });
  async function reported(user: User, projectId: string, body?: Record<string, unknown>) {
    const res = await report(user, projectId, body);
    expect(res.statusCode).toBe(201);
    return (JSON.parse(res.payload) as CreateProjectReportResponse).item;
  }
  const handle = (user: User, id: string, body: Record<string, unknown>) =>
    call(user, "PATCH", `/admin/project-reports/${id}`, body);
  async function handled(id: string, body: Record<string, unknown>) {
    const res = await handle(admin, id, body);
    expect(res.statusCode).toBe(200);
    return (JSON.parse(res.payload) as UpdateAdminProjectReportResponse).item;
  }
  async function list(status?: string) {
    const res = await call(
      admin,
      "GET",
      `/admin/project-reports${status ? `?status=${status}` : ""}`,
    );
    expect(res.statusCode).toBe(200);
    return (JSON.parse(res.payload) as AdminProjectReportsResponse).items;
  }
  const about = (items: AdminProjectReport[], projectId: string) =>
    items.filter((item) => item.project.id === projectId);

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    db = drizzle(pool);
    await ensureMigrated(process.env.DATABASE_URL!);
    await db.insert(denylistPatterns).values({ label: denied, pattern: denied });
    app = await buildApp({ pool, evaluateModeration: async () => true });
    admin = await createUser("admin", "admin");
  });

  afterAll(async () => {
    await db.delete(denylistPatterns).where(eq(denylistPatterns.pattern, denied));
    await app.close();
    await pool.end();
  });

  describe("demo link", () => {
    const body = { title: `Bike map ${run}`, summary: "A map of bike lanes." };

    it("is saved, shown everywhere, changed and cleared, without the API opening it", async () => {
      const alice = await createUser("demo-owner");
      const fetched = vi.spyOn(globalThis, "fetch");
      const created = await call(alice, "POST", "/projects", { ...body, demoUrl });
      expect(created.statusCode).toBe(201);
      const { item } = JSON.parse(created.payload) as ProjectResponse;
      expect(item.demoUrl).toBe(demoUrl);

      const hub = JSON.parse((await call(alice, "GET", "/projects")).payload) as ProjectsResponse;
      expect(hub.items.find((one) => one.id === item.id)?.demoUrl).toBe(demoUrl);
      const profile = await call(null, "GET", `/users/${alice.id}/projects`);
      expect((JSON.parse(profile.payload) as UserProjectsResponse).items[0]?.demoUrl).toBe(demoUrl);

      const patch = async (change: Record<string, unknown>) =>
        (
          JSON.parse(
            (await call(alice, "PATCH", `/projects/${item.id}`, change)).payload,
          ) as ProjectResponse
        ).item.demoUrl;
      expect(await patch({ title: `Bike map 2 ${run}` })).toBe(demoUrl);
      expect(await patch({ demoUrl: "https://other.example.org/x" })).toBe(
        "https://other.example.org/x",
      );
      expect(await patch({ demoUrl: null })).toBeUndefined();
      expect(fetched).not.toHaveBeenCalled();
      fetched.mockRestore();
    });

    it("refuses an unsafe address and one the moderation rejects", async () => {
      const alice = await createUser("demo-refused");
      const projectId = await createProject(alice);
      for (const bad of ["http://example.org", "https://localhost", "https://10.0.0.1"]) {
        await expectError(
          await call(alice, "POST", "/projects", { ...body, demoUrl: bad }),
          400,
          "invalid_demo_url",
        );
        await expectError(
          await call(alice, "PATCH", `/projects/${projectId}`, { demoUrl: bad }),
          400,
          "invalid_demo_url",
        );
      }
      await expectError(
        await call(alice, "PATCH", `/projects/${projectId}`, {
          demoUrl: `https://${denied}.example.org`,
        }),
        422,
        "content_rejected",
      );
    });
  });

  describe("reports", () => {
    it("any member outside the team reports a project, once while it is open", async () => {
      const alice = await createUser("owner");
      const bob = await createUser("reporter");
      const carol = await createUser("contributor");
      const dan = await createUser("invited");
      const projectId = await createProject(alice);
      await db.insert(projectContributors).values([
        { projectId, userId: carol.id, status: "accepted" },
        { projectId, userId: dan.id, status: "pending" },
      ]);

      expect((await report(null, projectId)).statusCode).toBe(401);
      await expectError(await report(alice, projectId), 403, "own_project");
      await expectError(await report(carol, projectId), 403, "own_project");
      await expectError(await report(bob, randomUUID()), 404, "project_not_found");
      await expectError(await report(bob, "nope"), 404, "project_not_found");
      for (const bad of [
        { reason: "boring" },
        { details: "a".repeat(1001) },
        { status: "dismissed" },
      ]) {
        await expectError(await report(bob, projectId, bad), 400, "invalid_body");
      }

      // Two clicks at once keep one report.
      const twice = await Promise.all([report(bob, projectId), report(bob, projectId)]);
      expect(twice.map((res) => res.statusCode).sort()).toEqual([201, 409]);
      await expectError(await report(bob, projectId), 409, "already_reported");
      // Someone invited is not on the team yet.
      await reported(dan, projectId, { reason: "not_theirs" });

      const mine = about(await list(), projectId).find((one) => one.reporter.id === bob.id)!;
      await handled(mine.id, { status: "dismissed" });
      await reported(bob, projectId);
      // The first one cannot come back while the second is open.
      await expectError(
        await handle(admin, mine.id, { status: "open" }),
        409,
        "already_reported",
      );
    });

    it("limits a member to a number of reports per day", async () => {
      const alice = await createUser("limit-owner");
      const bob = await createUser("limit-reporter");
      const projectId = await createProject(alice);
      const row = {
        projectId,
        reporterId: bob.id,
        reason: "spam" as const,
        status: "dismissed" as const,
        snapshotTitle: "Bike map",
        snapshotSummary: "A map of bike lanes.",
      };
      await db
        .insert(projectReports)
        .values(Array.from({ length: PROJECT_REPORTS_PER_DAY }, () => row));
      await expectError(await report(bob, projectId), 429, "rate_limited");
      await db
        .update(projectReports)
        .set({ createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) })
        .where(eq(projectReports.reporterId, bob.id));
      await reported(bob, projectId);
    });

    it("keeps what was reported, and the team sees no trace of it", async () => {
      const alice = await createUser("snapshot-owner");
      const bob = await createUser("snapshot-reporter");
      const projectId = await createProject(alice, "Before");
      const before = await call(alice, "GET", `/projects/${projectId}`);
      await reported(bob, projectId, { reason: "other", details: "  Look at the demo.  " });
      expect((await call(alice, "GET", `/projects/${projectId}`)).payload).toBe(before.payload);

      await call(alice, "PATCH", `/projects/${projectId}`, {
        title: `After ${run}`,
        demoUrl: null,
      });
      const [item] = about(await list(), projectId);
      expect(item).toMatchObject({
        reason: "other",
        details: "Look at the demo.",
        status: "open",
        reporter: { id: bob.id, displayName: `snapshot-reporter ${run}` },
        project: { title: `After ${run}`, owner: { id: alice.id }, deleted: false },
        reported: { title: `Before ${run}`, summary: "A map of bike lanes.", demoUrl },
      });
    });

    it("only an admin reads and handles them", async () => {
      const alice = await createUser("admin-owner");
      const bob = await createUser("admin-reporter");
      const projectId = await createProject(alice);
      const { id } = await reported(bob, projectId);

      for (const user of [alice, bob]) {
        await expectError(await call(user, "GET", "/admin/project-reports"), 403, "forbidden");
        await expectError(await handle(user, id, { status: "dismissed" }), 403, "forbidden");
      }
      expect((await call(null, "GET", "/admin/project-reports")).statusCode).toBe(401);
      await expectError(
        await call(admin, "GET", "/admin/project-reports?status=nope"),
        400,
        "invalid_status",
      );
      await expectError(
        await handle(admin, randomUUID(), { status: "dismissed" }),
        404,
        "report_not_found",
      );
      await expectError(
        await handle(admin, id, { status: "dismissed", deleteProject: true }),
        400,
        "invalid_body",
      );

      const dashboard = async () =>
        (JSON.parse((await call(admin, "GET", "/admin/dashboard")).payload) as AdminDashboardResponse)
          .stats.openProjectReports;
      expect(await dashboard()).toBeGreaterThanOrEqual(1);

      const dismissed = await handled(id, { status: "dismissed" });
      expect(dismissed).toMatchObject({ status: "dismissed", handledBy: { id: admin.id } });
      expect(dismissed.handledAt).toBeDefined();
      expect(about(await list(), projectId)).toEqual([]);
      expect(about(await list("dismissed"), projectId)).toHaveLength(1);
      // Open ones first, whatever their age.
      const all = (await list("all")).map((one) => one.status === "open");
      expect(all.lastIndexOf(true)).toBeLessThan(all.indexOf(false));

      const reopened = await handled(id, { status: "open" });
      expect(reopened.handledBy).toBeUndefined();
      expect(reopened.handledAt).toBeUndefined();
    });

    it("deleting the project closes every open report about it", async () => {
      const alice = await createUser("delete-owner");
      const bob = await createUser("delete-reporter");
      const carol = await createUser("delete-second");
      const byAdmin = await createProject(alice, "By admin");
      const byOwner = await createProject(alice, "By owner");
      const first = await reported(bob, byAdmin);
      await reported(carol, byAdmin);
      await reported(bob, byOwner);

      const item = await handled(first.id, { status: "resolved", deleteProject: true });
      expect(item).toMatchObject({ status: "resolved", project: { deleted: true } });
      expect((await call(null, "GET", `/projects/${byAdmin}`)).statusCode).toBe(404);
      const closed = about(await list("resolved"), byAdmin);
      expect(closed.map((one) => one.handledBy?.id)).toEqual([admin.id, admin.id]);
      await expectError(await report(carol, byAdmin), 404, "project_not_found");

      expect((await call(alice, "DELETE", `/projects/${byOwner}`)).statusCode).toBe(204);
      const [own] = await db
        .select()
        .from(projectReports)
        .where(and(eq(projectReports.projectId, byOwner), eq(projectReports.reporterId, bob.id)));
      expect(own).toMatchObject({ status: "resolved", handledBy: null });
    });
  });
});
