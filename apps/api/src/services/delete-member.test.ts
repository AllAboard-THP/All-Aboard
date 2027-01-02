import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import * as t from "../db/schema.js";
import { HELP_REQUEST_SUMMARY_REQUESTED } from "../intuition/outbox.js";
import { getAvatarStorage } from "../lib/avatar-storage.js";
import { getMediaStorage } from "../lib/media-storage/index.js";
import { getProjectCoverStorage } from "../lib/project-cover-storage.js";
import { ensureMigrated } from "../test/ensure-migrated.js";
import { deleteMember, findMemberId, type MemberFileStorages } from "./delete-member.js";

describe.skipIf(!process.env.DATABASE_URL)("deleteMember", () => {
  let pool: pg.Pool;
  let db: ReturnType<typeof drizzle<typeof t>>;
  beforeAll(async () => {
    await ensureMigrated(process.env.DATABASE_URL!);
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 });
    db = drizzle(pool, { schema: t });
  });
  afterAll(() => pool?.end());

  /** In everything the member is or writes, and in nothing else. */
  let trace: string;
  let world: Awaited<ReturnType<typeof build>>;
  let removed: string[];
  let storages: MemberFileStorages;

  async function one<T extends pg.QueryResultRow>(query: Promise<T[]>): Promise<T> {
    return (await query)[0]!;
  }
  const member = (fullName: string, role: "student" | "mentor" | "admin" = "student") =>
    one(
      db
        .insert(t.users)
        .values({ email: `${fullName.toLowerCase()}@test.local`, role, fullName })
        .returning(),
    );

  /** Zoé, who leaves, and two people who stay: each has something on the other's side. */
  async function build() {
    const run = randomUUID().slice(0, 8);
    trace = `zoe-${run}`;
    const zoe = await member(trace, "mentor");
    const [bob, lea] = [await member(`bob-${run}`, "mentor"), await member(`lea-${run}`)];
    const text = `words of ${trace}`;
    const subject = await one(
      db.insert(t.subjects).values({ name: run, slug: run, postsCount: 5 }).returning(),
    );
    const skill = await one(db.insert(t.skills).values({ slug: run, label: run }).returning());

    // Help requests: hers, one from before the account ids, one deleted, and Bob's.
    const ask = (authorId: string, title: string, more = {}) =>
      one(
        db.insert(t.helpRequests).values({ authorId, title, subjectId: subject.id, ...more }).returning(),
      );
    const hers = await ask(zoe.id, text);
    await ask(zoe.email, text);
    await ask(zoe.id, text, { deletedAt: new Date() });
    const bobs = await ask(bob.id, `question of bob ${run}`, {
      status: "resolved",
      responsesCount: 2,
      likesCount: 2,
      bookmarksCount: 1,
      aiSummary: `Solution : ${trace} : ${text}`,
    });
    const reply = (helpRequestId: string, authorId: string, body: string) =>
      one(db.insert(t.responses).values({ helpRequestId, authorId, body }).returning());
    await reply(hers.id, bob.id, "reply of bob to her");
    const helpful = await reply(bobs.id, zoe.id, text);
    const kept = await reply(bobs.id, lea.id, `reply of lea ${run}`);
    await db
      .update(t.helpRequests)
      .set({ helpfulResponseId: helpful.id })
      .where(eq(t.helpRequests.id, bobs.id));
    await db.insert(t.likes).values([
      { userId: zoe.id, helpRequestId: bobs.id },
      { userId: lea.id, helpRequestId: bobs.id },
    ]);
    await db.insert(t.bookmarks).values({ userId: zoe.id, helpRequestId: bobs.id });

    // Chat: her conversation with Bob, and the one of Bob and Léa.
    const talk = async (a: string, b: string) => {
      const conversation = await one(
        db.insert(t.conversations).values({ directKey: [a, b].sort().join(":") }).returning(),
      );
      await db
        .insert(t.conversationParticipants)
        .values([a, b].map((userId) => ({ conversationId: conversation.id, userId })));
      const say = (userId: string, body: string, attachmentKey?: string) =>
        one(
          db
            .insert(t.messages)
            .values({ conversationId: conversation.id, userId, body, attachmentKey })
            .returning(),
        );
      return { id: conversation.id, say };
    };
    const withBob = await talk(zoe.id, bob.id);
    const voice = await withBob.say(zoe.id, text, `${withBob.id}/voice.webm`);
    await withBob.say(bob.id, "answer of bob", `${withBob.id}/photo.webp`);
    const others = await talk(bob.id, lea.id);
    const between = await others.say(bob.id, "between us", `${others.id}/kept.webp`);
    await db.insert(t.messageReactions).values({ messageId: voice.id, userId: bob.id, emoji: "👍" });
    const note = await one(
      db
        .insert(t.messageAnnotations)
        .values({ messageId: voice.id, authorId: bob.id, atMs: 0, body: "note", resolvedBy: zoe.id })
        .returning(),
    );
    await db
      .insert(t.messageAnnotationReplies)
      .values({ annotationId: note.id, authorId: zoe.id, body: text });
    await db.insert(t.chatReports).values({
      reporterId: bob.id,
      reportedUserId: zoe.id,
      conversationId: withBob.id,
      messageId: voice.id,
      snapshotBody: text,
      snapshotAttachmentKey: `${withBob.id}/reported.webm`,
      reason: "other",
    });
    // Handled by her, about other people: the report stays.
    const handled = await one(
      db
        .insert(t.chatReports)
        .values({
          reporterId: bob.id,
          reportedUserId: lea.id,
          conversationId: others.id,
          messageId: between.id,
          reason: "other",
          status: "resolved",
          handledBy: zoe.id,
        })
        .returning(),
    );
    await db.insert(t.memberConnections).values({
      pairKey: [zoe.id, lea.id].sort().join(":"),
      requesterId: zoe.id,
      recipientId: lea.id,
      note: text,
    });
    await db.insert(t.userBlocks).values({ blockerId: lea.id, blockedId: zoe.id });

    // Missions: hers, done by Léa, and Bob's, where she applied.
    const post = (authorId: string, title: string) =>
      one(
        db
          .insert(t.missions)
          .values({ authorId, kind: "freelance", title, description: title })
          .returning(),
      );
    const apply = (missionId: string, applicantId: string, message: string) =>
      one(db.insert(t.missionApplications).values({ missionId, applicantId, message }).returning());
    const herMission = await post(zoe.id, text);
    const done = await apply(herMission.id, lea.id, "hire me");
    const validated = await one(
      db
        .insert(t.experienceCertifications)
        .values({
          missionId: herMission.id,
          applicationId: done.id,
          recipientId: lea.id,
          attesterId: zoe.id,
          comment: text,
        })
        .returning(),
    );
    const bobsMission = await post(bob.id, "mission of bob");
    await apply(bobsMission.id, zoe.id, text);

    // Projects and resources, with the votes of other people.
    const own = (ownerId: string, title: string, coverVersion?: string) =>
      one(
        db.insert(t.projects).values({ ownerId, title, summary: title, coverVersion }).returning(),
      );
    const cover = randomUUID();
    const reportedCover = randomUUID();
    const herProject = await own(zoe.id, text, cover);
    const bobsProject = await own(bob.id, "project of bob", randomUUID());
    await db.insert(t.projectContributors).values([
      { projectId: herProject.id, userId: lea.id },
      { projectId: bobsProject.id, userId: zoe.id },
    ]);
    await db
      .insert(t.projectUpdates)
      .values({ projectId: bobsProject.id, authorId: zoe.id, body: text });
    await db.insert(t.projectReports).values({
      projectId: herProject.id,
      reporterId: lea.id,
      reason: "other",
      snapshotTitle: text,
      snapshotSummary: text,
      snapshotCoverVersion: reportedCover,
    });
    const vote = await one(
      db.insert(t.projectVotes).values({ projectId: herProject.id, voterId: bob.id }).returning(),
    );
    await db.insert(t.resources).values({ userId: zoe.id, title: text, body: text });

    // +1s both ways, what the outbox keeps of all this, and signatures asked of Bob.
    const plusOne = (attesterId: string, recipientId: string) =>
      one(
        db
          .insert(t.certifications)
          .values({ attesterId, recipientId, skillId: skill.id })
          .returning(),
      );
    const received = await plusOne(bob.id, zoe.id);
    await plusOne(zoe.id, lea.id);
    const keptPlusOne = await plusOne(bob.id, lea.id);
    const event = (eventType: string, aggregateId: string, payload: object = { id: aggregateId }) => ({
      eventType,
      aggregateId,
      payload,
    });
    await db.insert(t.outboxEvents).values([
      event("help_request.created", hers.id, { id: hers.id, title: text, authorId: zoe.id }),
      event("certification.attested", received.id),
      event("certification.attested", keptPlusOne.id),
      event("experience.attested", validated.id),
      event("project_vote.changed", vote.id),
    ]);
    const sign = (sourceType: string, sourceId: string) =>
      one(
        db
          .insert(t.memberAttestations)
          .values({
            userId: bob.id,
            action: "deposit",
            sourceType,
            sourceId,
            termId: "0x1",
            assetsWei: "1",
          })
          .returning(),
      );
    const signatures = {
      gone: [await sign("certification", received.id), await sign("project_vote", vote.id)],
      kept: await sign("certification", keptPlusOne.id),
    };

    // Ways to sign in and to reach her.
    await db
      .insert(t.webauthnCredentials)
      .values({ userId: zoe.id, credentialId: trace, publicKey: "key" });
    await db
      .insert(t.oauthAccounts)
      .values({ userId: zoe.id, provider: "google", providerAccountId: trace, email: zoe.email });
    await db
      .insert(t.pushSubscriptions)
      .values({ userId: zoe.id, endpoint: `https://push.test/${trace}`, p256dh: "p", auth: "a" });
    await db
      .insert(t.githubAccounts)
      .values({ userId: zoe.id, githubId: Math.floor(Math.random() * 1e12), login: trace });

    return {
      zoe, bob, lea, subject, skill, bobs, kept, others, handled, bobsMission, bobsProject, herProject,
      keptPlusOne, signatures, cover, reportedCover, withBob,
    };
  }

  beforeEach(async () => {
    world = await build();
    removed = [];
    const note = (kind: string) => async (...parts: string[]) => {
      removed.push([kind, ...parts].join(" "));
    };
    storages = {
      messages: { delete: note("message") },
      avatars: { delete: note("avatar") },
      covers: { delete: note("cover") },
    };
  });

  /** Other files read the same outbox and the same reports: leave them nothing. */
  afterEach(async () => {
    const people = [world.zoe.id, world.bob.id, world.lea.id];
    await db.update(t.users).set({ role: "student" }).where(inArray(t.users.id, people));
    for (const id of people) {
      if (await findMemberId(db, id)) await deleteMember(db, id, { dryRun: false, storages });
    }
    await db.delete(t.subjects).where(eq(t.subjects.id, world.subject.id));
    await db.delete(t.skills).where(eq(t.skills.id, world.skill.id));
  });

  /** Every column of the database that holds the name, the address or the id of the member. */
  async function traces(): Promise<string[]> {
    const { rows } = await pool.query<{ table: string; column: string }>(
      `select c.table_name as "table", c.column_name as "column"
       from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
       where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
         and c.data_type in ('uuid', 'text', 'character varying', 'jsonb', 'ARRAY')`,
    );
    const found = await Promise.all(
      rows.map(async ({ table, column }) => {
        const hit = await pool.query(
          `select 1 from "${table}" where "${column}"::text like any($1) limit 1`,
          [[`%${trace}%`, `%${world.zoe.id}%`]],
        );
        return hit.rowCount ? `${table}.${column}` : null;
      }),
    );
    return found.filter((one) => one !== null);
  }

  it("leaves no trace of the member in any table", async () => {
    // The fixture is worth something only if she is everywhere to begin with.
    expect((await traces()).length).toBeGreaterThan(40);
    const result = await deleteMember(db, world.zoe.id, { dryRun: false, storages });
    expect(result.deleted).toBe(true);
    expect(await traces()).toEqual([]);
  });

  it("says what goes, hers and other people's", async () => {
    const result = await deleteMember(db, world.zoe.id, { dryRun: true, storages });
    expect(result).toEqual({
      member: { id: world.zoe.id, displayName: trace },
      deleted: false,
      own: {
        requests: 3,
        replies: 1,
        messages: 1,
        resources: 1,
        projects: 1,
        missions: 1,
        missionApplications: 1,
        plusOnesGiven: 1,
      },
      others: {
        repliesToTheirRequests: 1,
        messagesWrittenToThem: 1,
        applicationsToTheirMissions: 1,
        missionsTheyValidated: 1,
        contributorsOfTheirProjects: 1,
      },
      openReports: 2,
      files: { messages: 3, covers: 2 },
    });
  });

  it("changes nothing in a dry run", async () => {
    const before = await traces();
    await deleteMember(db, world.zoe.id, { dryRun: true, storages });
    expect(await traces()).toEqual(before);
    expect(removed).toEqual([]);
    const request = await one(
      db.select().from(t.helpRequests).where(eq(t.helpRequests.id, world.bobs.id)),
    );
    expect(request).toMatchObject({ responsesCount: 2, likesCount: 2, bookmarksCount: 1 });
  });

  it("deletes her files, those of her conversations, and no other", async () => {
    await deleteMember(db, world.zoe.id, { dryRun: false, storages });
    expect(removed.sort()).toEqual(
      [
        `avatar ${world.zoe.id}`,
        `cover ${world.herProject.id} ${world.cover}`,
        `cover ${world.herProject.id} ${world.reportedCover}`,
        `message ${world.withBob.id}/photo.webp`,
        `message ${world.withBob.id}/reported.webm`,
        `message ${world.withBob.id}/voice.webm`,
      ].sort(),
    );
  });

  it("finds these files where the app put them", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "delete-member-"));
    vi.stubEnv("MESSAGE_MEDIA_STORAGE", "local");
    vi.stubEnv("AVATAR_STORAGE_DIR", path.join(dir, "avatars"));
    vi.stubEnv("PROJECT_COVER_STORAGE_DIR", path.join(dir, "projects"));
    vi.stubEnv("MESSAGE_MEDIA_STORAGE_DIR", path.join(dir, "messages"));
    try {
      const image = Buffer.from("image");
      await getAvatarStorage().save(world.zoe.id, image);
      await getAvatarStorage().save(world.bob.id, image);
      await getProjectCoverStorage().save(world.herProject.id, world.cover, {
        page: image,
        thumb: image,
        share: image,
      });
      const send = (conversationId: string) =>
        getMediaStorage().save({
          conversationId,
          messageId: randomUUID(),
          buffer: image,
          mimeType: "image/webp",
        });
      const attachmentKey = await send(world.withBob.id);
      await send(world.others.id);
      await db
        .update(t.messages)
        .set({ attachmentKey })
        .where(eq(t.messages.conversationId, world.withBob.id));
      const files = async () => {
        const entries = await fs.readdir(dir, { recursive: true, withFileTypes: true });
        return entries.filter((entry) => entry.isFile()).map((entry) => entry.parentPath);
      };
      expect(await files()).toHaveLength(7);

      await deleteMember(db, world.zoe.id, { dryRun: false });
      expect((await files()).sort()).toEqual([
        path.join(dir, "avatars"),
        path.join(dir, "messages", world.others.id),
      ]);
    } finally {
      vi.unstubAllEnvs();
      await fs.rm(dir, { recursive: true });
    }
  });

  it("keeps what other people made without her, with the right counters", async () => {
    await deleteMember(db, world.zoe.id, { dryRun: false, storages });
    const request = await one(
      db.select().from(t.helpRequests).where(eq(t.helpRequests.id, world.bobs.id)),
    );
    expect(request).toMatchObject({
      status: "resolved",
      responsesCount: 1,
      likesCount: 1,
      bookmarksCount: 0,
      helpfulResponseId: null,
    });
    const subject = await one(
      db.select().from(t.subjects).where(eq(t.subjects.id, world.subject.id)),
    );
    // Two visible requests of hers go; the deleted one had left the counter already.
    expect(subject.postsCount).toBe(3);
    const count = async (table: string, id: string) =>
      (await pool.query(`select 1 from ${table} where id = $1`, [id])).rowCount;
    for (const [table, id] of [
      ["responses", world.kept.id],
      ["conversations", world.others.id],
      ["chat_reports", world.handled.id],
      ["missions", world.bobsMission.id],
      ["projects", world.bobsProject.id],
      ["certifications", world.keptPlusOne.id],
    ] as const) {
      expect([table, await count(table, id)]).toEqual([table, 1]);
    }
  });

  it("drops the summaries that quoted her, and asks for new ones", async () => {
    await deleteMember(db, world.zoe.id, { dryRun: false, storages });
    // The tests of the worker run at the same time, and may have written it already.
    const request = await one(
      db.select().from(t.helpRequests).where(eq(t.helpRequests.id, world.bobs.id)),
    );
    expect(request.aiSummary ?? "").not.toContain(trace);
    const asked = await db
      .select({ type: t.outboxEvents.eventType })
      .from(t.outboxEvents)
      .where(eq(t.outboxEvents.aggregateId, world.bobs.id));
    expect(asked).toEqual([{ type: HELP_REQUEST_SUMMARY_REQUESTED }]);
  });

  it("publishes nothing more about her, and asks nobody to sign for her", async () => {
    await deleteMember(db, world.zoe.id, { dryRun: false, storages });
    const ids = [...world.signatures.gone, world.signatures.kept].map((row) => row.id);
    const signatures = await db
      .select({ id: t.memberAttestations.id, status: t.memberAttestations.status })
      .from(t.memberAttestations)
      .where(inArray(t.memberAttestations.id, ids));
    expect(Object.fromEntries(signatures.map((row) => [row.id, row.status]))).toEqual({
      [world.signatures.gone[0]!.id]: "cancelled",
      [world.signatures.gone[1]!.id]: "cancelled",
      [world.signatures.kept.id]: "pending",
    });
    const events = await db
      .select({ id: t.outboxEvents.aggregateId })
      .from(t.outboxEvents)
      .where(eq(t.outboxEvents.aggregateId, world.keptPlusOne.id));
    expect(events).toHaveLength(1);
  });

  it("deletes nothing when the storage fails, and works the next time", async () => {
    const before = await traces();
    const broken = {
      ...storages,
      messages: { delete: () => Promise.reject(new Error("storage down")) },
    };
    await expect(
      deleteMember(db, world.zoe.id, { dryRun: false, storages: broken }),
    ).rejects.toThrow("storage down");
    expect(await traces()).toEqual(before);
    await deleteMember(db, world.zoe.id, { dryRun: false, storages });
    expect(await traces()).toEqual([]);
  });

  it.each([
    ["owner", (id: string) => id],
    ["pair_key", (id: string) => `${id}:someone`],
  ])("stops when a table it does not know names the member: %s", async (column, value) => {
    const table = `later_${randomUUID().slice(0, 8)}`;
    await pool.query(`create table ${table} (${column} text)`);
    try {
      await pool.query(`insert into ${table} values ($1)`, [value(world.zoe.id)]);
      await expect(
        deleteMember(db, world.zoe.id, { dryRun: false, storages }),
      ).rejects.toThrow(`${table}.${column}`);
      expect(removed).toEqual([]);
      expect(await findMemberId(db, world.zoe.id)).toBe(world.zoe.id);
    } finally {
      await pool.query(`drop table ${table}`);
    }
  });

  it("refuses an admin, an unknown member and anything that is not an id", async () => {
    await db.update(t.users).set({ role: "admin" }).where(eq(t.users.id, world.zoe.id));
    const attempt = (id: string) => deleteMember(db, id, { dryRun: false, storages });
    await expect(attempt(world.zoe.id)).rejects.toThrow("is an admin");
    await expect(attempt(randomUUID())).rejects.toThrow("No member");
    await expect(attempt(world.zoe.email)).rejects.toThrow("not the id");
    expect(removed).toEqual([]);
  });

  it("finds a member by id, profile address or email, and never by chance", async () => {
    const { id, email } = world.zoe;
    for (const target of [
      id,
      ` ${id.toUpperCase()} `,
      `https://allaboard.fr/users/${id}`,
      `https://allaboard.fr/en/users/${id}?tab=projects`,
      `https://allaboard.fr/u/${id}`,
      email.toUpperCase(),
    ]) {
      expect([target, await findMemberId(db, target)]).toEqual([target, id]);
    }
    for (const target of ["", "%", trace, `https://allaboard.fr/missions/${id}`, randomUUID()]) {
      expect([target, await findMemberId(db, target)]).toEqual([target, null]);
    }
  });

  it.each([
    ["a file sent to her", "message"],
    ["a cover she adds", "cover"],
  ])("waits for %s at the same time, and deletes it", async (_what, kind) => {
    let deletion: Promise<unknown> | undefined;
    const file = randomUUID();
    await db.transaction(async (tx) => {
      if (kind === "message") {
        await tx.insert(t.messages).values({
          conversationId: world.withBob.id,
          userId: world.bob.id,
          body: "one last file",
          attachmentKey: `${world.withBob.id}/${file}.webp`,
        });
      } else {
        await tx
          .insert(t.projects)
          .values({ ownerId: world.zoe.id, title: "last", summary: "last", coverVersion: file });
      }
      deletion = deleteMember(db, world.zoe.id, { dryRun: false, storages });
      await tx.execute(sql`select pg_sleep(0.3)`);
    });
    await deletion;
    expect(removed.filter((one) => one.startsWith(kind) && one.includes(file))).toHaveLength(1);
  });

  it("makes someone who writes to her afterwards wait, then fail", async () => {
    let inserted: Promise<unknown> | undefined;
    const slow = {
      ...storages,
      avatars: {
        delete: async () => {
          inserted = db
            .insert(t.userBlocks)
            .values({ blockerId: world.bob.id, blockedId: world.zoe.id })
            .then(() => "written", () => "refused");
          await db.execute(sql`select pg_sleep(0.2)`);
        },
      },
    };
    await deleteMember(db, world.zoe.id, { dryRun: false, storages: slow });
    expect(await inserted).toBe("refused");
    expect(await traces()).toEqual([]);
  });
});
