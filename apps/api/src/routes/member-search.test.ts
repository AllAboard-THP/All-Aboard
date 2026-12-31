import { randomUUID } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  AuthMeResponse,
  MemberSearchResponse,
  PublicUserResponse,
  RegisterResponse,
  UserRole,
} from "@allaboard/types";

import { buildApp } from "../app";
import {
  certifications,
  helpRequests,
  memberConnections,
  responses,
  skills,
  userBlocks,
  users,
} from "../db/schema";
import { directKeyFor } from "../lib/direct-key";
import {
  MEMBER_SEARCH_LIMIT,
  MEMBER_SEARCHES_PER_MINUTE,
  nameWords,
  parseMemberSearch,
} from "../services/member-search";
import { ensureMigrated } from "../test/ensure-migrated.js";

type Member = { id: string; role: UserRole };

describe("the words of a member search", () => {
  it("folds capitals, accents and the letters that have none to remove", () => {
    expect(nameWords("  Zoé   MARTIN ")).toEqual(["zoe", "martin"]);
    expect(nameWords("Łukasz Øster Đặng Œuvrard Weiß")).toEqual([
      "lukasz", "oster", "dang", "oeuvrard", "weiss",
    ]);
    expect(nameWords("Jean-Pierre N’Diaye")).toEqual(["jean", "pierre", "n", "diaye"]);
  });

  it("needs two letters, all words together, and leaves nothing for the query to trip on", () => {
    expect(parseMemberSearch("z")).toBeNull();
    expect(parseMemberSearch(" ' & | ! :* ")).toBeNull();
    expect(parseMemberSearch(undefined)).toBeNull();
    expect(parseMemberSearch(["zoe"])).toBeNull();
    expect(parseMemberSearch("J M")).toEqual(["j", "m"]);
    expect(parseMemberSearch("zo:* | (x) & !y'")).toEqual(["zo", "x", "y"]);
    expect(parseMemberSearch("a".repeat(500))?.[0]).toHaveLength(100);
  });
});

/** Docs/product/member-search.md, slice 1. */
describe.skipIf(!process.env.DATABASE_URL)("search for members (database)", () => {
  let pool: pg.Pool;
  let db: ReturnType<typeof drizzle>;
  let app: Awaited<ReturnType<typeof buildApp>>;

  /** A last name nobody else has, so that tests do not see each other's members. */
  const family = () => `Zq${randomUUID().replace(/[^a-z]/g, "")}${Date.now().toString(36).replace(/\d/g, "")}`;

  async function member(
    fullName: string | null,
    values: Partial<typeof users.$inferInsert> = {},
  ): Promise<Member> {
    const [row] = await db
      .insert(users)
      .values({
        email: `search-${randomUUID()}@test.local`,
        role: "student",
        fullName,
        searchable: true,
        ...values,
      })
      .returning({ id: users.id, role: users.role });
    return row!;
  }
  const call = (user: Member, method: "GET" | "PATCH" | "POST", url: string, payload?: object) =>
    app.inject({
      method,
      url,
      headers: { authorization: `Bearer ${app.jwt.sign({ sub: user.id, role: user.role })}` },
      ...(payload ? { payload } : {}),
    });
  const search = async (viewer: Member, q: string) => {
    const res = await call(viewer, "GET", `/users?q=${encodeURIComponent(q)}`);
    expect(res.statusCode, res.payload).toBe(200);
    return res.json<MemberSearchResponse>();
  };
  const found = async (viewer: Member, q: string) =>
    (await search(viewer, q)).items.map(({ member: { displayName } }) => displayName);

  const connect = (a: Member, b: Member, status: "accepted" | "pending" | "ignored" = "accepted") =>
    db.insert(memberConnections).values({
      pairKey: directKeyFor(a.id, b.id),
      requesterId: a.id,
      recipientId: b.id,
      status,
      requestedAt: new Date(),
    });
  /** `helper` answers a question of `author`: something in common. */
  async function answerQuestion(helper: Member, author: Member) {
    const [question] = await db
      .insert(helpRequests)
      .values({ title: "N+1 queries in Rails", authorId: author.id })
      .returning({ id: helpRequests.id });
    await db
      .insert(responses)
      .values({ helpRequestId: question!.id, authorId: helper.id, body: "Use includes" });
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

  describe("names", () => {
    it("finds the start of each word, in any order, without accents, hyphens or apostrophes", async () => {
      const last = family();
      const viewer = await member("Bob");
      const names = [
        `Zoé ${last}`, `Jean-Pierre ${last}`, `N'Diaye ${last}`, `N’Diaye-Awa ${last}`,
        `Łukasz ${last}`, `J. ${last}`,
      ];
      for (const name of names) await member(name);

      const by = async (first: string) => (await found(viewer, `${first} ${last}`)).sort();
      expect(await by("zoe")).toEqual([names[0]]);
      expect(await by("ZOÉ")).toEqual([names[0]]);
      expect(await found(viewer, `${last.slice(0, 9)} zo`)).toEqual([names[0]]);
      expect(await by("pierre")).toEqual([names[1]]);
      expect(await by("jeanp")).toEqual([names[1]]);
      expect(await by("jean-pierre")).toEqual([names[1]]);
      expect(await by("ndiaye")).toEqual([names[2], names[3]].sort());
      expect(await by("diaye")).toEqual([names[2], names[3]].sort());
      expect(await by("n'diaye")).toEqual([names[2], names[3]].sort());
      expect(await by("lukasz")).toEqual([names[4]]);
      expect(await by("j")).toEqual([names[1], names[5]].sort());
      // The middle of a word, or a typing error, finds nobody.
      expect(await by("oe")).toEqual([]);
      expect(await by("zoo")).toEqual([]);
    });

    it("folds names in the database and in the API alike", async () => {
      for (const name of [
        "Zoé Martin", "ÉLODIE", "Jean-Pierre", "N’Diaye O'Connor", "Łukasz Øster", "Weiß Œuvrard Ægir",
        "Nguyễn Văn Đặng", "Gökçe Şahin Işık İpek", "李 小龙", "J. R. R. (Bob) 3rd", "user.name@x",
      ]) {
        const { id } = await member(name);
        const { rows } = await db.execute<{ words: string[] }>(
          sql`SELECT tsvector_to_array(name_search) AS words FROM users WHERE id = ${id}`,
        );
        const expected = new Set([...nameWords(name), ...nameWords(name.replace(/['’-]+/g, ""))]);
        expect([...rows[0]!.words].sort(), name).toEqual([...expected].sort());
      }
    });

    it("never reads the e-mail address behind a member without a name", async () => {
      const local = family().toLowerCase();
      const viewer = await member("Bob");
      await member(null, { email: `${local}@test.local` });
      await member("  ", { email: `${local}.two@test.local` });
      expect(await found(viewer, local)).toEqual([]);
    });
  });

  describe("who appears", () => {
    it("shows those who agreed, and one's own crew whatever they chose", async () => {
      const last = family();
      const viewer = await member(`Me ${last}`);
      await member(`Yes ${last}`);
      const no = await member(`No ${last}`, { searchable: false });
      const unasked = await member(`Unasked ${last}`, { searchable: null });
      expect(await found(viewer, last)).toEqual([`Yes ${last}`]);

      // Something in common is not enough.
      await answerQuestion(no, viewer);
      expect(await found(viewer, last)).toEqual([`Yes ${last}`]);
      await connect(no, viewer);
      await connect(viewer, unasked);
      expect(await found(viewer, last)).toEqual([`No ${last}`, `Unasked ${last}`, `Yes ${last}`]);
      // A request is not the crew.
      const asking = await member(`Asking ${last}`, { searchable: false });
      await connect(asking, viewer, "pending");
      expect(await found(viewer, last)).not.toContain(`Asking ${last}`);
    });

    it("answers the same for a hidden, a blocked and an unknown name, both ways", async () => {
      const [hidden, blocked, blocking] = [family(), family(), family()];
      const viewer = await member("Bob");
      await member(`Ann ${hidden}`, { searchable: false });
      const a = await member(`Ann ${blocked}`);
      const b = await member(`Ann ${blocking}`);
      await db.insert(userBlocks).values([
        { blockerId: viewer.id, blockedId: a.id },
        { blockerId: b.id, blockedId: viewer.id },
      ]);
      const unknown = await search(viewer, family());
      for (const name of [hidden, blocked, blocking]) {
        expect(await search(viewer, name)).toEqual(unknown);
      }
      expect(unknown).toEqual({
        items: [],
        pagination: { page: 1, limit: MEMBER_SEARCH_LIMIT, hasMore: false },
      });
    });

    it("needs a session", async () => {
      expect((await app.inject({ method: "GET", url: "/users?q=zoe" })).statusCode).toBe(401);
    });
  });

  describe("results", () => {
    it("puts the crew first, then what is shared, then names, and never counts +1s", async () => {
      const last = family();
      const viewer = await member("Bob");
      const stranger = await member(`Bea ${last}`, { headline: "Rails" });
      await member(`Àlex ${last}`);
      const helper = await member(`Yan ${last}`);
      const friend = await member(`Zed ${last}`, { avatarUrl: "https://example.org/z.png" });
      await answerQuestion(helper, viewer);
      await connect(friend, viewer);
      const names = [`Zed ${last}`, `Yan ${last}`, `Àlex ${last}`, `Bea ${last}`];
      expect(await found(viewer, last)).toEqual(names);

      const [skill] = await db
        .insert(skills)
        .values({ slug: `s-${randomUUID()}`, label: "Rails" })
        .returning({ id: skills.id });
      for (const attester of [helper, friend, viewer]) {
        await db
          .insert(certifications)
          .values({ recipientId: stranger.id, attesterId: attester.id, skillId: skill!.id });
      }
      const { items } = await search(viewer, last);
      expect(items.map(({ member: { displayName } }) => displayName)).toEqual(names);
      expect(items[0]).toEqual({
        member: { id: friend.id, displayName: `Zed ${last}`, avatarUrl: "https://example.org/z.png" },
        connection: "connected",
      });
      expect(items[1]).toMatchObject({
        connection: "none",
        context: { kind: "help", title: "N+1 queries in Rails", answeredBy: "them" },
      });
      expect(items[3]).toEqual({
        member: { id: stranger.id, displayName: `Bea ${last}`, headline: "Rails" },
        connection: "none",
      });
    });

    it("says who waits for whom, without telling that a request was ignored", async () => {
      const last = family();
      const viewer = await member("Bob");
      const [asked, ignoredMe, asksMe, iIgnored] = [
        await member(`A ${last}`), await member(`B ${last}`),
        await member(`C ${last}`), await member(`D ${last}`),
      ];
      await connect(viewer, asked, "pending");
      await connect(viewer, ignoredMe, "ignored");
      await connect(asksMe, viewer, "pending");
      await connect(iIgnored, viewer, "ignored");
      expect((await search(viewer, last)).items.map(({ connection }) => connection)).toEqual([
        "outgoing", "outgoing", "incoming", "none",
      ]);
    });

    it("stops at one page, and says when a more precise name is needed", async () => {
      const last = family();
      const viewer = await member("Bob");
      const friend = await member(`Zz ${last}`);
      for (let i = 0; i < MEMBER_SEARCH_LIMIT - 1; i += 1) await member(`Ann ${last}`);
      await connect(viewer, friend);
      const exact = await search(viewer, last);
      expect([exact.items.length, exact.pagination.hasMore]).toEqual([MEMBER_SEARCH_LIMIT, false]);

      await member(`Ann ${last}`);
      const more = await search(viewer, last);
      expect([more.items.length, more.pagination.hasMore]).toEqual([MEMBER_SEARCH_LIMIT, true]);
      expect(more.items[0]!.member.id).toBe(friend.id);
    });

    it("refuses too short a name, then too many searches in a minute", async () => {
      const viewer = await member("Bob");
      const short = await call(viewer, "GET", "/users?q=z");
      expect([short.statusCode, short.json()]).toEqual([400, { error: "search_too_short" }]);
      const statuses = await Promise.all(
        Array.from({ length: MEMBER_SEARCHES_PER_MINUTE }, () => call(viewer, "GET", "/users?q=zz")),
      );
      expect(new Set(statuses.map((res) => res.statusCode))).toEqual(new Set([200]));
      const refused = await call(viewer, "GET", "/users?q=zz");
      expect([refused.statusCode, refused.json()]).toEqual([429, { error: "rate_limited" }]);
      // Each member has their own limit.
      expect((await call(await member("Zoe"), "GET", "/users?q=zz")).statusCode).toBe(200);
    });
  });

  describe("the setting", () => {
    const me = async (user: Member) =>
      (await call(user, "GET", "/auth/me")).json<AuthMeResponse>().searchable;

    it("takes effect at once, and stays private", async () => {
      const last = family();
      const viewer = await member("Bob");
      const zoe = await member(`Zoé ${last}`, { searchable: null });
      const profile = async () =>
        (await app.inject({ method: "GET", url: `/users/${zoe.id}` })).json<PublicUserResponse>().profile;
      const before = await profile();
      expect(await me(zoe)).toBeNull();

      expect((await call(zoe, "PATCH", "/users/me", { searchable: true })).statusCode).toBe(200);
      expect(await me(zoe)).toBe(true);
      expect(await found(viewer, last)).toEqual([`Zoé ${last}`]);
      await call(zoe, "PATCH", "/users/me", { searchable: false });
      expect(await me(zoe)).toBe(false);
      expect(await found(viewer, last)).toEqual([]);
      expect(await profile()).toEqual(before);
      expect((await call(zoe, "PATCH", "/users/me", { searchable: null })).statusCode).toBe(400);
    });

    it("comes from the sign-up form that announced it, and is asked otherwise", async () => {
      const register = async (extra: object) => {
        const res = await app.inject({
          method: "POST",
          url: "/auth/register",
          payload: {
            email: `search-${randomUUID()}@test.local`,
            password: "long-enough-password",
            fullName: "New Member",
            acceptCgu: true,
            ...extra,
          },
        });
        expect(res.statusCode, res.payload).toBeLessThan(300);
        const { userId, role } = res.json<RegisterResponse>();
        return { id: userId, role };
      };
      expect(await me(await register({ searchable: true }))).toBe(true);
      expect(await me(await register({}))).toBeNull();
    });

    it("comes with the terms after a Google sign-in, and never replaces an answer", async () => {
      const google = await member("Zoé", { searchable: null, cguAcceptedAt: null });
      expect((await call(google, "POST", "/legal/accept")).statusCode).toBe(200);
      expect(await me(google)).toBeNull();
      expect((await call(google, "POST", "/legal/accept", { searchable: true })).statusCode).toBe(200);
      expect(await me(google)).toBe(true);
      expect((await call(google, "POST", "/legal/accept", { searchable: "yes" })).statusCode).toBe(400);

      const said = await member("Ann", { searchable: false });
      await call(said, "POST", "/legal/accept", { searchable: true });
      const [row] = await db.select().from(users).where(eq(users.id, said.id));
      expect(row!.searchable).toBe(false);
    });
  });
});
