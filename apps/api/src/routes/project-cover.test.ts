import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type {
  AdminProjectReportsResponse,
  ProjectResponse,
  ProjectsResponse,
} from "@allaboard/types";
import { buildApp } from "../app";
import { denylistPatterns, projects, users } from "../db/schema";
import { localProjectCoverStorage } from "../lib/project-cover-storage";
import { COVER_MAX_BYTES } from "../services/project-cover-image";
import { ensureMigrated } from "../test/ensure-migrated.js";
import { hubOfProject } from "../test/hub-of-project.js";
import { COVER_UPLOADS_PER_HOUR } from "./project-cover";

type User = { id: string };

describe.skipIf(!process.env.DATABASE_URL)("project covers (database)", () => {
  let pool: pg.Pool;
  let db: ReturnType<typeof drizzle>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let storageDir: string;
  let admin: User;
  let image: Buffer;
  const run = randomUUID().slice(0, 8);
  const denied = `denied${run}`;

  /** Without a password: nobody signs in here. */
  async function createUser(name: string, role: "student" | "admin" = "student") {
    const [row] = await db
      .insert(users)
      .values({
        email: `cover-${name}-${run}@test.local`,
        passwordHash: null,
        role,
        fullName: `${name} ${run}`,
      })
      .returning({ id: users.id });
    return row!;
  }

  async function createProject(owner: User) {
    const [row] = await db
      .insert(projects)
      .values({ ownerId: owner.id, title: `Bike map ${run}`, summary: "A map of bike lanes." })
      .returning({ id: projects.id });
    return row!.id;
  }

  const auth = (user: User | null): Record<string, string> =>
    user ? { authorization: `Bearer ${app.jwt.sign({ sub: user.id })}` } : {};

  const call = (
    user: User | null,
    method: "GET" | "POST" | "PATCH" | "DELETE",
    url: string,
    payload?: Record<string, unknown>,
  ) => app.inject({ method, url, headers: auth(user), ...(payload ? { payload } : {}) });

  const put = (user: User | null, projectId: string, body = image, contentType = "image/png") =>
    app.inject({
      method: "PUT",
      url: `/projects/${projectId}/cover`,
      headers: { ...auth(user), "content-type": contentType },
      payload: body,
    });

  async function upload(owner: User, projectId: string) {
    const res = await put(owner, projectId);
    expect(res.statusCode, res.payload).toBe(200);
    return (JSON.parse(res.payload) as ProjectResponse).item.cover!.version;
  }

  async function read(viewer: User | null, projectId: string) {
    const res = await call(viewer, "GET", `/projects/${projectId}`);
    return (JSON.parse(res.payload) as ProjectResponse).item;
  }

  const open = (viewer: User | null, projectId: string, version: string, format = "") =>
    call(viewer, "GET", `/projects/${projectId}/cover/${version}${format && `?format=${format}`}`);

  const files = (projectId: string) =>
    fs.readdir(path.join(storageDir, projectId)).catch(() => [] as string[]);

  async function expectError(
    res: Awaited<ReturnType<typeof call>>,
    status: number,
    error: string,
  ) {
    expect([res.statusCode, JSON.parse(res.payload)]).toEqual([status, { error }]);
  }

  async function report(user: User, projectId: string) {
    const res = await call(user, "POST", `/projects/${projectId}/reports`, {
      reason: "inappropriate",
    });
    expect(res.statusCode).toBe(201);
    return (JSON.parse(res.payload) as { item: { id: string } }).item.id;
  }
  const handle = (id: string, body: Record<string, unknown>) =>
    call(admin, "PATCH", `/admin/project-reports/${id}`, body);
  async function reportedCover(id: string) {
    const res = await call(admin, "GET", "/admin/project-reports?status=all");
    const { items } = JSON.parse(res.payload) as AdminProjectReportsResponse;
    return items.find((item) => item.id === id)!.reported.cover;
  }

  beforeAll(async () => {
    storageDir = await fs.mkdtemp(path.join(os.tmpdir(), "allaboard-covers-"));
    vi.stubEnv("PROJECT_COVER_STORAGE_DIR", storageDir);
    vi.stubEnv("MESSAGE_MEDIA_STORAGE", "local");
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    db = drizzle(pool);
    await ensureMigrated(process.env.DATABASE_URL!);
    await db.insert(denylistPatterns).values({ label: denied, pattern: denied });
    app = await buildApp({ pool, evaluateModeration: async () => true });
    admin = await createUser("admin", "admin");
    image = await sharp({
      create: { width: 800, height: 450, channels: 3, background: "#14614f" },
    })
      .png()
      .toBuffer();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await db.delete(denylistPatterns).where(eq(denylistPatterns.pattern, denied));
    await app.close();
    await pool.end();
    await fs.rm(storageDir, { recursive: true, force: true });
    vi.unstubAllEnvs();
  });

  it("the owner adds a cover, everyone sees it, a new one replaces it", async () => {
    const alice = await createUser("owner");
    const projectId = await createProject(alice);
    const first = await upload(alice, projectId);

    for (const [format, type] of [
      ["", "image/webp"],
      ["thumb", "image/webp"],
      ["share", "image/jpeg"],
    ] as const) {
      const res = await open(null, projectId, first, format);
      expect([res.statusCode, res.headers["content-type"]]).toEqual([200, type]);
      expect(res.headers["cache-control"]).toBe("private, max-age=86400");
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
    }
    expect((await open(null, projectId, first, "huge")).statusCode).toBe(400);

    const described = await call(alice, "PATCH", `/projects/${projectId}`, {
      coverAlt: "  A map of Bordeaux.  ",
    });
    expect(described.statusCode).toBe(200);
    expect((await read(null, projectId)).cover).toEqual({
      version: first,
      alt: "A map of Bordeaux.",
    });
    const hub = JSON.parse(
      (await call(alice, "GET", await hubOfProject(db, projectId))).payload,
    ) as ProjectsResponse;
    expect(hub.items.find((one) => one.id === projectId)?.cover?.version).toBe(first);
    await expectError(
      await call(alice, "PATCH", `/projects/${projectId}`, { coverAlt: `a ${denied} map` }),
      422,
      "content_rejected",
    );
    expect(
      (await call(alice, "PATCH", `/projects/${projectId}`, { coverAlt: "a".repeat(141) }))
        .statusCode,
    ).toBe(400);

    const second = await upload(alice, projectId);
    await expectError(await open(null, projectId, first), 404, "cover_not_found");
    expect((await open(null, projectId, second)).statusCode).toBe(200);
    expect((await files(projectId)).sort()).toEqual(
      [`${second}-thumb.webp`, `${second}.jpg`, `${second}.webp`].sort(),
    );

    expect((await call(alice, "DELETE", `/projects/${projectId}/cover`)).statusCode).toBe(204);
    const after = await read(alice, projectId);
    expect([after.cover, after.coverRemovedByModeration]).toEqual([undefined, undefined]);
    expect(await files(projectId)).toEqual([]);
    // Nothing left to remove: still fine.
    expect((await call(alice, "DELETE", `/projects/${projectId}/cover`)).statusCode).toBe(204);
  });

  it("only the owner uploads, and only a usable picture", async () => {
    const alice = await createUser("strict-owner");
    const bob = await createUser("strict-other");
    const projectId = await createProject(alice);
    expect((await put(null, projectId)).statusCode).toBe(401);
    await expectError(await put(bob, projectId), 403, "forbidden");
    await expectError(await put(admin, projectId), 403, "forbidden");
    await expectError(await put(alice, randomUUID()), 404, "project_not_found");
    await expectError(
      await call(bob, "DELETE", `/projects/${projectId}/cover`),
      403,
      "forbidden",
    );

    await expectError(await put(alice, projectId, Buffer.from("text")), 400, "invalid_image");
    await expectError(await put(alice, projectId, image, "image/gif"), 400, "invalid_image");
    await expectError(
      await put(alice, projectId, Buffer.alloc(COVER_MAX_BYTES + 1)),
      413,
      "image_too_large",
    );
    const small = await sharp(image).resize(640, 360).png().toBuffer();
    await expectError(await put(alice, projectId, small), 400, "image_too_small");
    expect((await read(alice, projectId)).cover).toBeUndefined();
    expect(await files(projectId)).toEqual([]);
    // Only this route takes a picture as its body.
    const elsewhere = await app.inject({
      method: "PATCH",
      url: `/projects/${projectId}`,
      headers: { ...auth(alice), "content-type": "image/png" },
      payload: image,
    });
    expect(elsewhere.statusCode).toBe(415);
  });

  it("limits the uploads of a member per hour", async () => {
    const alice = await createUser("limit-owner");
    const projectId = await createProject(alice);
    // Refused files count: they cost the same work.
    for (let i = 0; i < COVER_UPLOADS_PER_HOUR; i += 1) {
      expect((await put(alice, projectId, Buffer.from("text"))).statusCode).toBe(400);
    }
    await expectError(await put(alice, projectId), 429, "rate_limited");
  });

  it("an admin removes a reported cover, and the owner is told until the next one", async () => {
    const alice = await createUser("moderated-owner");
    const bob = await createUser("moderated-reporter");
    const projectId = await createProject(alice);
    const version = await upload(alice, projectId);
    const reportId = await report(bob, projectId);
    expect(await reportedCover(reportId)).toEqual({ version, current: true });

    await expectError(
      await handle(reportId, { status: "dismissed", removeCover: true }),
      400,
      "invalid_body",
    );
    const res = await handle(reportId, { status: "resolved", removeCover: true });
    expect(res.statusCode).toBe(200);
    expect(await reportedCover(reportId)).toBeUndefined();
    expect(await files(projectId)).toEqual([]);

    const own = await read(alice, projectId);
    expect([own.cover, own.coverRemovedByModeration]).toEqual([undefined, true]);
    expect((await read(bob, projectId)).coverRemovedByModeration).toBeUndefined();
    expect((await read(null, projectId)).coverRemovedByModeration).toBeUndefined();
    await upload(alice, projectId);
    expect((await read(alice, projectId)).coverRemovedByModeration).toBeUndefined();

    // From the project page too.
    expect((await call(admin, "DELETE", `/projects/${projectId}/cover`)).statusCode).toBe(204);
    expect((await read(alice, projectId)).coverRemovedByModeration).toBe(true);
  });

  it("keeps a reported cover for admins only, until the report is closed", async () => {
    const alice = await createUser("kept-owner");
    const bob = await createUser("kept-first");
    const carol = await createUser("kept-second");
    const projectId = await createProject(alice);
    const version = await upload(alice, projectId);
    const first = await report(bob, projectId);
    const second = await report(carol, projectId);
    const next = await upload(alice, projectId);

    expect(await reportedCover(first)).toEqual({ version, current: false });
    for (const viewer of [null, alice, bob]) {
      await expectError(await open(viewer, projectId, version), 404, "cover_not_found");
    }
    const kept = await open(admin, projectId, version);
    expect([kept.statusCode, kept.headers["cache-control"]]).toEqual([200, "private, no-store"]);

    // The admin has not seen the new one: it stays, and so does the report.
    await expectError(
      await handle(first, { status: "resolved", removeCover: true }),
      409,
      "cover_changed",
    );
    expect((await read(null, projectId)).cover?.version).toBe(next);

    expect((await handle(first, { status: "dismissed" })).statusCode).toBe(200);
    expect((await open(admin, projectId, version)).statusCode).toBe(200);
    expect((await handle(second, { status: "dismissed" })).statusCode).toBe(200);
    await expectError(await open(admin, projectId, version), 404, "cover_not_found");
    expect(await reportedCover(first)).toBeUndefined();
    expect((await files(projectId)).every((name) => name.startsWith(next))).toBe(true);
    expect(await files(projectId)).toHaveLength(3);
  });

  it("deleting the project deletes its files, kept ones included", async () => {
    const alice = await createUser("delete-owner");
    const bob = await createUser("delete-reporter");
    const projectId = await createProject(alice);
    const version = await upload(alice, projectId);
    const reportId = await report(bob, projectId);
    const next = await upload(alice, projectId);
    expect(await files(projectId)).toHaveLength(6);

    expect(
      (await handle(reportId, { status: "resolved", deleteProject: true })).statusCode,
    ).toBe(200);
    expect(await files(projectId)).toEqual([]);
    for (const one of [version, next]) {
      await expectError(await open(admin, projectId, one), 404, "cover_not_found");
    }
    await expectError(await put(alice, projectId), 404, "project_not_found");
  });

  it("removes the cover from the page even when its files cannot be deleted", async () => {
    const alice = await createUser("storage-owner");
    const projectId = await createProject(alice);
    const version = await upload(alice, projectId);
    vi.spyOn(localProjectCoverStorage, "delete").mockRejectedValue(new Error("down"));
    expect((await call(alice, "DELETE", `/projects/${projectId}/cover`)).statusCode).toBe(204);
    await expectError(await open(null, projectId, version), 404, "cover_not_found");
  });

  it("serves nothing but covers", async () => {
    const alice = await createUser("names-owner");
    const projectId = await createProject(alice);
    for (const name of [randomUUID(), "nope", "..%2F..%2Fpackage.json"]) {
      expect((await open(admin, projectId, name)).statusCode, name).toBe(404);
    }
  });
});
