import { randomUUID } from "node:crypto";
import pg from "pg";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentProjectSuggestBody, AgentProjectSuggestResponse } from "@allaboard/types";
import { buildApp } from "../app";
import { defaultSeedSkills, seedSkills, seedUsers } from "../db/seed";
import { skills, users } from "../db/schema";
import { ensureMigrated } from "../test/ensure-migrated.js";
import { PROJECT_SUGGESTIONS_PER_DAY, PROJECT_SUGGESTIONS_PER_DAY_SITE } from "./project-suggestions";

const seedPassword =
  process.env.DEV_SEED_PASSWORD?.trim() || process.env.MVP_LOGIN_PASSWORD?.trim() || "";
const TEXT =
  "# Bike map\n\nA map of the bike lanes of a city, built with React and TypeScript for people who ride to work.";
const SUMMARY = "A map of the bike lanes of a city, for people who ride to work.";

describe.skipIf(!process.env.DATABASE_URL || !seedPassword)("project suggestions (database)", () => {
  let pool: pg.Pool;
  let db: ReturnType<typeof drizzle>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let idOf: Map<string, string>;
  const run = randomUUID().slice(0, 8);
  const inactive = `inactive-${run}`;
  const available = vi.fn<() => Promise<boolean>>();
  const suggest =
    vi.fn<(body: AgentProjectSuggestBody) => Promise<AgentProjectSuggestResponse | null>>();

  async function createUser(name: string) {
    const email = `suggest-${name}-${run}@test.local`;
    await seedUsers(db, [{ email, role: "student", password: seedPassword, fullName: name }]);
    const [row] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
    return row!;
  }

  async function call(
    user: { id: string } | null,
    method: "GET" | "POST",
    payload?: Record<string, unknown>,
    target = app,
  ) {
    const res = await target.inject({
      method,
      url: "/projects/suggestions",
      headers: user ? { authorization: `Bearer ${target.jwt.sign({ sub: user.id })}` } : {},
      ...(payload ? { payload } : {}),
    });
    return { status: res.statusCode, body: JSON.parse(res.payload) as unknown };
  }

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    db = drizzle(pool);
    await ensureMigrated(process.env.DATABASE_URL!);
    await seedSkills(db, defaultSeedSkills());
    await db.insert(skills).values({ slug: inactive, label: inactive, active: false });
    const rows = await db
      .select({ id: skills.id, slug: skills.slug })
      .from(skills)
      .where(inArray(skills.slug, ["react", "typescript", inactive]));
    idOf = new Map(rows.map(({ id, slug }) => [slug, id]));
    app = await buildApp({ pool, projectSuggester: { available, suggest } });
  });
  beforeEach(() => {
    available.mockReset().mockResolvedValue(true);
    suggest.mockReset().mockResolvedValue({ summary: SUMMARY, skills: ["react", "typescript"] });
  });
  afterAll(async () => {
    await db.delete(skills).where(eq(skills.slug, inactive));
    await app.close();
    await pool.end();
  });

  it("is for signed-in members", async () => {
    expect((await call(null, "GET")).status).toBe(401);
    expect((await call(null, "POST", { text: TEXT, locale: "en" })).status).toBe(401);
    expect(suggest).not.toHaveBeenCalled();
  });

  it("says whether the help is available", async () => {
    const alice = await createUser("alice");
    expect(await call(alice, "GET")).toEqual({ status: 200, body: { available: true } });
    available.mockResolvedValue(false);
    expect(await call(alice, "GET")).toEqual({ status: 200, body: { available: false } });
  });

  it("proposes a summary and skills, and sends the active catalogue", async () => {
    const bob = await createUser("bob");
    expect(await call(bob, "POST", { text: `  ${TEXT}\n`, locale: "fr" })).toEqual({
      status: 200,
      body: { summary: SUMMARY, skillIds: [idOf.get("react"), idOf.get("typescript")] },
    });
    const sent = suggest.mock.calls[0]![0];
    expect(Object.keys(sent).sort()).toEqual(["locale", "skills", "text"]);
    expect(sent).toMatchObject({ text: TEXT, locale: "fr" });
    expect(sent.skills).toContainEqual({ slug: "typescript", label: "TypeScript" });
    expect(sent.skills.map(({ slug }) => slug)).not.toContain(inactive);
  });

  it("checks the answer again", async () => {
    const carol = await createUser("carol");
    const ask = () => call(carol, "POST", { text: TEXT, locale: "en" });
    suggest.mockResolvedValueOnce({ summary: null, skills: ["react", "react", inactive, "made-up"] });
    expect(await ask()).toEqual({
      status: 200,
      body: { summary: null, skillIds: [idOf.get("react")] },
    });
    const refused = { status: 503, body: { error: "suggestions_unavailable" } };
    for (const summary of ["a".repeat(281), "Go to https://evil.example now", "All on evil.com now"]) {
      suggest.mockResolvedValueOnce({ summary, skills: ["react"] });
      expect(await ask()).toEqual(refused);
    }
    suggest.mockResolvedValueOnce(null);
    expect(await ask()).toEqual(refused);
  });

  it("refuses a text that is too short, too long, or a language the site does not have", async () => {
    const dave = await createUser("dave");
    for (const payload of [
      { text: `${"a".repeat(99)}   `, locale: "en" },
      { text: "a".repeat(20_001), locale: "en" },
      { text: TEXT, locale: "de" },
      { text: TEXT },
    ]) {
      expect(await call(dave, "POST", payload)).toEqual({
        status: 400,
        body: { error: "invalid_body" },
      });
    }
    expect(suggest).not.toHaveBeenCalled();
  });

  it("limits each member, and takes nothing from them while the Agent is off", async () => {
    const erin = await createUser("erin");
    const frank = await createUser("frank");
    const ask = (user: { id: string }) => call(user, "POST", { text: TEXT, locale: "en" });
    available.mockResolvedValueOnce(false);
    expect((await ask(erin)).status).toBe(503);
    for (let i = 0; i < PROJECT_SUGGESTIONS_PER_DAY; i += 1) {
      expect((await ask(erin)).status).toBe(200);
    }
    expect(await ask(erin)).toEqual({ status: 429, body: { error: "rate_limited" } });
    expect(suggest).toHaveBeenCalledTimes(PROJECT_SUGGESTIONS_PER_DAY);
    expect((await ask(frank)).status).toBe(200);
  });

  it("limits the whole site", async () => {
    const own = await buildApp({ pool, projectSuggester: { available, suggest } });
    const count = Math.ceil(PROJECT_SUGGESTIONS_PER_DAY_SITE / PROJECT_SUGGESTIONS_PER_DAY) + 1;
    const members = Array.from({ length: count }, (_, i) => ({
      email: `suggest-site-${i}-${run}@test.local`,
      role: "student" as const,
      fullName: `Site ${i}`,
    }));
    const rows = await db.insert(users).values(members).returning({ id: users.id });
    const ask = (user: { id: string }) =>
      call(user, "POST", { text: TEXT, locale: "en" }, own).then(({ status }) => status);
    const last = rows.pop()!;
    for (const user of rows) {
      const statuses = await Promise.all(
        Array.from({ length: PROJECT_SUGGESTIONS_PER_DAY }, () => ask(user)),
      );
      expect(new Set(statuses)).toEqual(new Set([200]));
    }
    expect(await ask(last)).toBe(429);
    await own.close();
  }, 30_000);
});
