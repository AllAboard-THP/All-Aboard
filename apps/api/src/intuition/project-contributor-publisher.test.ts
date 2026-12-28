import { randomUUID } from "node:crypto";
import pg from "pg";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { projectContributorTerms } from "@allaboard/blockchain";
import type { ProjectResponse, ProjectVoteResponse } from "@allaboard/types";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../app";
import {
  memberAttestations,
  outboxEvents,
  projectContributors,
  projects,
  projectVoteContributors,
  projectVotes,
  users,
} from "../db/schema";
import { ensureMigrated } from "../test/ensure-migrated.js";
import { fakeIntuitionChain } from "../test/fake-intuition-chain.js";
import { processProjectContributorEvents } from "./project-contributor-publisher";
import {
  PROJECT_CONTRIBUTOR_CLAIMS_MAX,
  PROJECT_CONTRIBUTOR_TERMS_EVENT,
} from "./project-team-positions";
import { INCLUSION_SOURCE } from "./unsigned-deposits";

const ORIGIN = "https://dev.allaboard.fr";

type User = { id: string };

describe.skipIf(!process.env.DATABASE_URL)(
  "co-contributor claims on Intuition (database)",
  () => {
    let pool: pg.Pool;
    let db: ReturnType<typeof drizzle>;
    let app: Awaited<ReturnType<typeof buildApp>>;
    const run = randomUUID().slice(0, 8);
    const savedEnv = { ...process.env };

    /** Without a password: nobody signs in here, and hashing them takes seconds on a busy machine. */
    async function createUsers(...names: string[]): Promise<User[]> {
      return db
        .insert(users)
        .values(
          names.map((name) => ({
            email: `claims-${name}-${run}@test.local`,
            passwordHash: null,
            role: "student" as const,
            fullName: `${name} ${run}`,
          })),
        )
        .returning({ id: users.id });
    }

    async function createProject(owner: User) {
      const [row] = await db
        .insert(projects)
        .values({ ownerId: owner.id, title: `Claims ${randomUUID().slice(0, 6)}`, summary: "A project made by a team." })
        .returning({ id: projects.id });
      return row!.id;
    }

    async function call(user: User, method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, payload?: Record<string, unknown>) {
      const res = await app.inject({
        method,
        url,
        headers: { authorization: `Bearer ${app.jwt.sign({ sub: user.id })}` },
        ...(payload ? { payload } : {}),
      });
      expect([200, 201, 204]).toContain(res.statusCode);
      return res.payload;
    }
    const vote = async (user: User, id: string, body: Record<string, unknown> = {}) =>
      JSON.parse(await call(user, "PUT", `/projects/${id}/vote`, body)) as ProjectVoteResponse;
    const answer = (user: User, id: string, status: string) =>
      call(user, "PATCH", `/projects/${id}/contributors/me`, { status });
    async function join(owner: User, id: string, member: User) {
      await call(owner, "POST", `/projects/${id}/contributors`, { userId: member.id });
      await answer(member, id, "accepted");
    }
    const read = async (user: User, id: string) =>
      (JSON.parse(await call(user, "GET", `/projects/${id}`)) as ProjectResponse).item;

    async function contributor(id: string, member: User) {
      const [row] = await db
        .select()
        .from(projectContributors)
        .where(and(eq(projectContributors.projectId, id), eq(projectContributors.userId, member.id)));
      return row!;
    }
    async function eventOf(id: string, member: User) {
      const row = await contributor(id, member);
      const events = await db
        .select()
        .from(outboxEvents)
        .where(and(eq(outboxEvents.eventType, PROJECT_CONTRIBUTOR_TERMS_EVENT), eq(outboxEvents.aggregateId, row.id)));
      expect(events.length).toBeLessThanOrEqual(1);
      return events[0] ?? null;
    }
    /** Deposits and redeems of `voter` for `member` on this project, oldest first. */
    async function steps(id: string, voter: User, member: User) {
      const rows = await db
        .select({ action: memberAttestations.action, status: memberAttestations.status, termId: memberAttestations.termId, id: memberAttestations.id })
        .from(memberAttestations)
        .innerJoin(projectVoteContributors, eq(memberAttestations.sourceId, projectVoteContributors.id))
        .innerJoin(projectVotes, eq(projectVoteContributors.voteId, projectVotes.id))
        .innerJoin(projectContributors, eq(projectVoteContributors.contributorId, projectContributors.id))
        .where(
          and(
            eq(memberAttestations.sourceType, INCLUSION_SOURCE),
            eq(projectVotes.projectId, id),
            eq(projectVotes.voterId, voter.id),
            eq(projectContributors.userId, member.id),
          ),
        )
        .orderBy(memberAttestations.createdAt);
      return rows;
    }
    const states = async (id: string, voter: User, member: User) =>
      (await steps(id, voter, member)).map((row) => `${row.action}:${row.status}`);
    async function publish(id: string, members: User[], fake = fakeIntuitionChain()) {
      const ids = await Promise.all(members.map(async (member) => (await contributor(id, member)).id));
      const result = await processProjectContributorEvents(db, fake.chain, { profileOrigin: ORIGIN, onlyIds: ids });
      return { result, fake };
    }
    const claimOf = (id: string, member: User) =>
      projectContributorTerms({ profileOrigin: ORIGIN, projectId: id, contributorId: member.id }).claim.id;

    beforeAll(async () => {
      pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
      db = drizzle(pool);
      await ensureMigrated(process.env.DATABASE_URL!);
      app = await buildApp({ pool, evaluateModeration: async () => false });
      Object.assign(process.env, {
        AA_BUNDLER_URL: "http://alto.test",
        AA_PAYMASTER_ADDRESS: "0x00000000000000000000000000000000000000aa",
        AA_PAYMASTER_SIGNER_PRIVATE_KEY: `0x${"11".repeat(32)}`,
        INTUITION_PROFILE_ORIGIN: ORIGIN,
      });
      delete process.env.INTUITION_NETWORK_ID;
      delete process.env.INTUITION_PROJECT_VOTES_ENABLED;
    });
    afterAll(async () => {
      process.env = savedEnv;
      await app.close();
      await pool.end();
    });

    it("the first +1 that includes someone asks for their claim, once, and one deposit per person", async () => {
      const [owner, bob, carol, voter, second] = await createUsers("a-owner", "a-bob", "a-carol", "a-voter", "a-second") as [User, User, User, User, User];
      const id = await createProject(owner);
      await join(owner, id, bob);
      await join(owner, id, carol);
      // Neither inviting nor accepting spends anything.
      expect([await eventOf(id, bob), await eventOf(id, carol)]).toEqual([null, null]);

      expect((await vote(voter, id)).viewerVoteSignature).toEqual({ status: "pending" });
      for (const member of [bob, carol]) {
        expect((await eventOf(id, member))!.processedAt).toBeNull();
        expect(await steps(id, voter, member)).toMatchObject([
          { action: "deposit", status: "pending", termId: claimOf(id, member) },
        ]);
      }

      const { result, fake } = await publish(id, [bob, carol]);
      expect(result.published).toBe(2);
      expect(fake.terms.has(claimOf(id, bob))).toBe(true);
      const seen = await read(second, id);
      expect(seen.contributors.map((one) => [one.id, one.proof?.claimTripleId])).toEqual([
        [bob.id, claimOf(id, bob)],
        [carol.id, claimOf(id, carol)],
      ]);
      expect(seen.contributors[0]!.proof!.txHash).toMatch(/^0x[0-9a-f]{64}$/);
      // Publishing does not queue a second deposit, a second voter does not ask again.
      expect(await states(id, voter, bob)).toEqual(["deposit:pending"]);
      await vote(second, id);
      expect((await eventOf(id, bob))!.processedAt).not.toBeNull();
      expect(await states(id, second, bob)).toEqual(["deposit:pending"]);
    });

    it("confirms a +1 once every deposit is, and withdraws them all", async () => {
      const [owner, bob, carol, voter] = await createUsers("b-owner", "b-bob", "b-carol", "b-voter") as [User, User, User, User];
      const id = await createProject(owner);
      await join(owner, id, bob);
      await vote(voter, id);
      const confirm = async (rowIds: string[]) =>
        db.update(memberAttestations).set({ status: "confirmed" }).where(inArray(memberAttestations.id, rowIds));
      const mine = await db.select().from(memberAttestations).where(eq(memberAttestations.userId, voter.id));
      const [ownerRow] = mine.filter((row) => row.sourceType === "project_vote");
      await confirm([ownerRow!.id]);
      expect((await read(voter, id)).viewerVoteSignature?.status).toBe("pending");
      await confirm((await steps(id, voter, bob)).map((row) => row.id));
      expect((await read(voter, id)).viewerVoteSignature?.status).toBe("confirmed");

      // Including Carol opens a step of her own.
      await join(owner, id, carol);
      expect((await vote(voter, id, { includeTeam: true })).viewerVoteSignature?.status).toBe("pending");
      expect(await states(id, voter, bob)).toEqual(["deposit:confirmed"]);
      expect(await states(id, voter, carol)).toEqual(["deposit:pending"]);

      // Bob leaves with a signed deposit: the voter has nothing to sign until they withdraw.
      await answer(bob, id, "left");
      expect(await states(id, voter, bob)).toEqual(["deposit:confirmed"]);
      await call(voter, "DELETE", `/projects/${id}/vote`);
      expect(await states(id, voter, bob)).toEqual(["deposit:confirmed", "redeem:pending"]);
      expect(await states(id, voter, carol)).toEqual(["deposit:cancelled"]);

      // Deleting the project drops unsigned deposits, never a redeem still to sign.
      const late = (await createUsers("b-late"))[0]!;
      await vote(late, id);
      await call(owner, "DELETE", `/projects/${id}`);
      expect(await states(id, late, carol)).toEqual(["deposit:cancelled"]);
      expect(await states(id, voter, bob)).toEqual(["deposit:confirmed", "redeem:pending"]);
      const left = await db
        .select({ action: memberAttestations.action })
        .from(memberAttestations)
        .where(and(eq(memberAttestations.userId, voter.id), eq(memberAttestations.status, "pending")));
      expect(left).toEqual([{ action: "redeem" }, { action: "redeem" }]);
    });

    it("creates nothing for someone who left first, and starts again when they come back", async () => {
      const [owner, bob, voter] = await createUsers("c-owner", "c-bob", "c-voter") as [User, User, User];
      const id = await createProject(owner);
      await join(owner, id, bob);
      await vote(voter, id);
      expect((await contributor(id, bob)).termsRequestedAt).toBeInstanceOf(Date);
      await call(owner, "DELETE", `/projects/${id}/contributors/${bob.id}`);
      expect(await states(id, voter, bob)).toEqual(["deposit:cancelled"]);

      const { result, fake } = await publish(id, [bob]);
      expect([result.skippedLeft, result.published]).toEqual([1, 0]);
      expect(fake.calls).toEqual({ atoms: [], triples: [] });
      // The project gets this claim back.
      expect((await contributor(id, bob)).termsRequestedAt).toBeNull();

      await join(owner, id, bob);
      expect((await eventOf(id, bob))!.processedAt).toBeNull();
      expect(await states(id, voter, bob)).toEqual(["deposit:cancelled", "deposit:pending"]);
      expect((await publish(id, [bob])).result.published).toBe(1);
      expect((await read(voter, id)).contributors[0]!.proof).toBeDefined();
    });

    it("stops at 10 claims for a project: no claim, no deposit waiting for ever", async () => {
      const [owner, bob, voter] = await createUsers("d-owner", "d-bob", "d-voter") as [User, User, User];
      const former = await createUsers(...Array.from({ length: PROJECT_CONTRIBUTOR_CLAIMS_MAX }, (_, n) => `d-former-${n}`));
      const id = await createProject(owner);
      await db.insert(projectContributors).values(
        former.map((user) => ({
          projectId: id,
          userId: user.id,
          status: "left" as const,
          // Old enough not to use the owner's invitations of the day.
          invitedAt: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000),
          termsRequestedAt: new Date(),
        })),
      );
      await join(owner, id, bob);
      const state = await vote(voter, id);
      expect(state.viewerVoteMissingIds).toEqual([]);
      expect(await eventOf(id, bob)).toBeNull();
      expect(await states(id, voter, bob)).toEqual([]);
      // The +1 still counts, and only waits for the owner's deposit.
      expect(state.viewerVoteSignature).toEqual({ status: "pending" });
    });

    it("gives a deposit to the +1s of slice 10 when the claim is created, and retries a failure", async () => {
      const [owner, bob, early, voter] = await createUsers("e-owner", "e-bob", "e-early", "e-voter") as [User, User, User, User];
      const id = await createProject(owner);
      await join(owner, id, bob);
      process.env.INTUITION_PROJECT_VOTES_ENABLED = "false";
      try {
        // Off: everything stays in Postgres.
        await vote(early, id);
        expect(await eventOf(id, bob)).toBeNull();
        expect(await states(id, early, bob)).toEqual([]);
      } finally {
        delete process.env.INTUITION_PROJECT_VOTES_ENABLED;
      }
      await vote(voter, id);
      expect(await states(id, early, bob)).toEqual([]);

      const fake = fakeIntuitionChain();
      fake.failOnce("rpc down");
      expect((await publish(id, [bob], fake)).result.errors).toBe(1);
      expect(await contributor(id, bob)).toMatchObject({ publishAttempts: 1, publishError: "rpc down", termsPublishedAt: null });
      expect((await publish(id, [bob], fake)).result.deferred).toBe(1);
      await db
        .update(projectContributors)
        .set({ nextPublishAt: null })
        .where(eq(projectContributors.id, (await contributor(id, bob)).id));
      expect((await publish(id, [bob], fake)).result.published).toBe(1);
      expect(await states(id, early, bob)).toEqual(["deposit:pending"]);
      expect(await states(id, voter, bob)).toEqual(["deposit:pending"]);
    });
  },
);
