import { randomUUID } from "node:crypto";
import type { GoogleAccountResponse } from "@allaboard/types";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../app.js";
import { oauthAccounts, users } from "../../db/schema.js";
import { ensureMigrated } from "../../test/ensure-migrated.js";

const WEB = "http://web.test";

describe.skipIf(!process.env.DATABASE_URL)("Google sign-in and link (database)", () => {
  let pool: pg.Pool;
  let db: ReturnType<typeof drizzle>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  const fetchMock = vi.fn();

  beforeAll(async () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "client");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "secret");
    vi.stubEnv("OAUTH_GOOGLE_CALLBACK_URL", `${WEB}/api/auth/google/callback`);
    vi.stubEnv("WEB_APP_URL", WEB);
    vi.stubGlobal("fetch", fetchMock);
    await ensureMigrated(process.env.DATABASE_URL!);
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    db = drizzle(pool);
    app = await buildApp({ pool });
  });
  afterAll(async () => {
    await app?.close();
    await pool?.end();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  beforeEach(() => {
    fetchMock.mockReset();
  });

  async function createMember(email = `member-${randomUUID()}@example.com`) {
    const [row] = await db
      .insert(users)
      .values({ email, passwordHash: null, role: "student", cguAcceptedAt: new Date() })
      .returning({ id: users.id, email: users.email });
    return row!;
  }
  type Member = Awaited<ReturnType<typeof createMember>>;

  /** The person who confirms on Google. */
  function google(email: string) {
    const person = { sub: `sub-${randomUUID()}`, email, email_verified: true };
    fetchMock.mockImplementation(async (url: string) =>
      Response.json(url.includes("/token") ? { access_token: "token" } : person),
    );
  }
  const get = (url: string, member?: Member, cookie?: string) =>
    app.inject({
      method: "GET",
      url,
      headers: {
        ...(member && {
          authorization: `Bearer ${app.jwt.sign({ sub: member.id, role: "student" })}`,
        }),
        ...(cookie && { cookie }),
      },
    });
  /** Leaves for Google: the signed state, and the cookie that stays in the browser. */
  async function leave(url: string, member?: Member) {
    const res = await get(url, member);
    expect(res.statusCode).toBe(302);
    return {
      state: new URL(String(res.headers.location)).searchParams.get("state")!,
      cookie: res.headers["set-cookie"]?.toString().split(";")[0],
    };
  }
  const comeBack = (query: Record<string, string>, member?: Member, cookie?: string) =>
    get(`/auth/google/callback?${new URLSearchParams(query)}`, member, cookie);
  /** A sign-in that leaves and comes back in the same browser. */
  async function signIn() {
    const { state, cookie } = await leave("/auth/google");
    return comeBack({ code: "c", state }, undefined, cookie);
  }
  /** The session that the answer opens, if any. */
  const sessionIn = (res: Awaited<ReturnType<typeof get>>) =>
    res.cookies.find((cookie) => cookie.name === "access_token")?.value;
  const linksOf = (member: Member) =>
    db.select().from(oauthAccounts).where(eq(oauthAccounts.userId, member.id));
  const account = async (member: Member) =>
    JSON.parse((await get("/me/google", member)).payload) as GoogleAccountResponse;

  it("opens no session on an account whose address was only typed", async () => {
    const member = await createMember();
    google(member.email);

    const res = await signIn();

    expect(res.headers.location).toBe(
      `${WEB}/login?auth_error=google_account_exists&returnTo=%2Fprofile`,
    );
    expect(sessionIn(res)).toBeUndefined();
    expect(await linksOf(member)).toHaveLength(0);
  });

  it("creates an account for a new address, with its id in the session", async () => {
    const email = `new-${randomUUID()}@example.com`;
    google(email);

    const res = await signIn();

    expect(res.headers.location).toBe(`${WEB}/onboarding`);
    const [user] = await db.select().from(users).where(eq(users.email, email));
    expect(app.jwt.decode<{ sub: string }>(sessionIn(res)!)!.sub).toBe(user!.id);
  });

  it("keeps the proof in a short cookie for the callback only, and drops it after use", async () => {
    google(`new-${randomUUID()}@example.com`);
    const [left] = (await get("/auth/google")).cookies;
    expect(left).toMatchObject({
      name: "google_oauth",
      path: "/api/auth/google/callback",
      httpOnly: true,
      sameSite: "Lax",
      maxAge: 600,
    });

    const back = (await signIn()).cookies.find((cookie) => cookie.name === left!.name);
    expect(back).toMatchObject({ value: "", path: left!.path });
    expect(back!.expires!.getTime()).toBe(0);
  });

  it("opens no session in a browser that did not start the sign-in", async () => {
    const email = `attacker-${randomUUID()}@example.com`;
    google(email);
    const { state } = await leave("/auth/google");
    const victim = await leave("/auth/google");

    for (const cookie of [undefined, victim.cookie]) {
      const res = await comeBack({ code: "c", state }, undefined, cookie);
      expect(res.headers.location).toBe(`${WEB}/?auth_error=oauth_failed`);
      expect(sessionIn(res)).toBeUndefined();
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await db.select().from(users).where(eq(users.email, email))).toHaveLength(0);
  });

  it("connects Google from the profile, then signs in with it", async () => {
    const member = await createMember();
    expect(await account(member)).toEqual({ configured: true, account: null });
    google(member.email);

    const { state } = await leave("/me/google/connect", member);
    const linked = await comeBack({ code: "c", state }, member);
    expect(linked.headers.location).toBe(`${WEB}/profile?google=linked`);
    expect(await account(member)).toMatchObject({ account: { email: member.email } });

    expect((await signIn()).headers.location).toBe(`${WEB}/feed`);
  });

  it("connects nothing unless the same member comes back", async () => {
    const member = await createMember();
    const other = await createMember();
    google(`someone-${randomUUID()}@example.com`);
    const { state } = await leave("/me/google/connect", member);

    for (const session of [undefined, other]) {
      const res = await comeBack({ code: "c", state }, session);
      expect(res.headers.location).toBe(`${WEB}/profile?google=failed`);
      expect(res.headers["set-cookie"]).toBeUndefined();
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await linksOf(member)).toHaveLength(0);
    expect(await linksOf(other)).toHaveLength(0);
  });

  it("says when the member declined on Google", async () => {
    const member = await createMember();
    const { state } = await leave("/me/google/connect", member);
    const res = await comeBack({ error: "access_denied", state }, member);
    expect(res.headers.location).toBe(`${WEB}/profile?google=denied`);
  });

  it("needs a session to connect", async () => {
    expect((await get("/me/google")).statusCode).toBe(401);
    expect((await get("/me/google/connect")).statusCode).toBe(401);
  });
});
