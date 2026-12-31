/** A small world for the tests of missions: members, missions and requests. */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { eq, like } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { expect } from "vitest";
import type { Mission, MissionApplicationResponse, MissionResponse } from "@allaboard/types";
import { buildApp } from "../app.js";
import {
  experienceCertifications,
  missionApplications,
  missions,
  missionSkills,
  skills,
  users,
} from "../db/schema.js";
import { ensureMigrated } from "./ensure-migrated.js";

export type User = { id: string };
type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
type Body = Record<string, unknown>;

const DAY_MS = 24 * 60 * 60 * 1000;

export async function openMissionWorld() {
  // The app has its own pool of 10, and many files run at once: Postgres takes 100 in all.
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 });
  const db = drizzle(pool);
  await ensureMigrated(process.env.DATABASE_URL!);
  const app = await buildApp();
  const run = randomUUID().slice(0, 8);
  /** Numbered, not random: tests create dozens of people with the same name. */
  let created = 0;

  async function user(name: string, role: "student" | "mentor" | "admin" = "student") {
    created += 1;
    const [row] = await db
      .insert(users)
      .values({
        email: `missions-${name}-${created}-${run}@test.local`,
        passwordHash: null,
        role,
        fullName: `${name} ${run}`,
      })
      .returning({ id: users.id });
    return row!;
  }

  async function skill(name: string) {
    const [row] = await db
      .insert(skills)
      .values({ slug: `${name}-${run}`, label: `${name} ${run}` })
      .returning();
    return row!;
  }

  /** Direct insert: the daily limit on missions is not what is tested here. */
  async function mission(
    author: User,
    values: Partial<typeof missions.$inferInsert> & { skillIds?: string[] } = {},
  ) {
    const { skillIds = [], ...rest } = values;
    const [row] = await db
      .insert(missions)
      .values({
        authorId: author.id,
        kind: "freelance",
        title: `Booking form ${run}`,
        description: "An accessible booking form, with tests.",
        places: 2,
        ...rest,
      })
      .returning({ id: missions.id });
    if (skillIds.length > 0) {
      await db
        .insert(missionSkills)
        .values(skillIds.map((skillId) => ({ missionId: row!.id, skillId })));
    }
    return row!.id;
  }

  const call = (viewer: User | null, method: Method, url: string, payload?: Body) =>
    app.inject({
      method,
      url,
      headers: viewer ? { authorization: `Bearer ${app.jwt.sign({ sub: viewer.id })}` } : {},
      ...(payload ? { payload } : {}),
    });
  /** Reads with any `authorization` header, valid or not. */
  const callWith = (authorization: string, url: string) =>
    app.inject({ method: "GET", url, headers: { authorization } });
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

  const read = async (viewer: User | null, id: string): Promise<Mission> =>
    (await ok<MissionResponse>(call(viewer, "GET", `/missions/${id}`))).item;
  const applying = (member: User, id: string) =>
    call(member, "POST", `/missions/${id}/applications`, { message: "I build forms." });
  const apply = async (member: User, id: string) =>
    (await ok<MissionApplicationResponse>(applying(member, id))).item.id;
  const deciding = (
    author: User,
    id: string,
    applicationId: string,
    decision: "accepted" | "rejected",
  ) => call(author, "POST", `/missions/${id}/applications/${applicationId}/decision`, { decision });
  const validating = (author: User, id: string, applicationId: string, body: Body = {}) =>
    call(author, "POST", `/missions/${id}/applications/${applicationId}/validate`, body);
  /** Applies and is accepted. */
  async function join(author: User, member: User, id: string) {
    const applicationId = await apply(member, id);
    await ok(deciding(author, id, applicationId, "accepted"));
    return applicationId;
  }

  /**
   * Sends a request while another action holds the mission and is not finished:
   * the two always cross, which chance alone rarely does.
   */
  async function during<T>(id: string, sql: string, value: string, request: () => PromiseLike<T>) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT id FROM missions WHERE id = $1 FOR UPDATE", [id]);
      await client.query(sql, [value]);
      const answer = Promise.resolve(request());
      // Long enough for the request to reach the mission and wait for it.
      await new Promise((resolve) => setTimeout(resolve, 250));
      await client.query("COMMIT");
      return await answer;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  async function close() {
    // Validations hold their mission and application: they go first.
    const ours = await db
      .select({ id: users.id })
      .from(users)
      .where(like(users.email, `missions-%-${run}@test.local`));
    for (const { id } of ours) {
      await db.delete(experienceCertifications).where(eq(experienceCertifications.attesterId, id));
    }
    for (const { id } of ours) {
      await db.delete(missionApplications).where(eq(missionApplications.applicantId, id));
      await db.delete(users).where(eq(users.id, id));
    }
    await db.delete(skills).where(like(skills.slug, `%-${run}`));
    await app.close();
    await pool.end();
  }

  return {
    db,
    during,
    pool,
    run,
    user,
    skill,
    mission,
    call,
    callWith,
    ok,
    refused,
    read,
    apply,
    applying,
    deciding,
    validating,
    join,
    close,
    daysFromNow: (days: number) => new Date(Date.now() + days * DAY_MS),
  };
}

export type MissionWorld = Awaited<ReturnType<typeof openMissionWorld>>;
