import { randomUUID } from "node:crypto";
import pg from "pg";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { projectTerms } from "@allaboard/blockchain";
import type { ProjectResponse, ProjectVoteResponse } from "@allaboard/types";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../app";
import { seedUsers } from "../db/seed";
import { memberAttestations, outboxEvents, projects, projectVotes, users } from "../db/schema";
import { ensureMigrated } from "../test/ensure-migrated.js";
import { fakeIntuitionChain } from "../test/fake-intuition-chain.js";
import { processProjectEvents, PROJECT_TERMS_EVENT } from "./project-publisher";

const seedPassword =
  process.env.DEV_SEED_PASSWORD?.trim() ||
  process.env.MVP_LOGIN_PASSWORD?.trim() ||
  "";

const ORIGIN = "https://dev.allaboard.fr";

/** Member signing on (ADR 0011): bundler, paymaster and profile origin set. */
const SIGNING_ENV = {
  AA_BUNDLER_URL: "http://alto.test",
  AA_PAYMASTER_ADDRESS: "0x00000000000000000000000000000000000000aa",
  AA_PAYMASTER_SIGNER_PRIVATE_KEY: `0x${"11".repeat(32)}`,
  INTUITION_PROFILE_ORIGIN: ORIGIN,
};

describe.skipIf(!process.env.DATABASE_URL || !seedPassword)(
  "project +1s on Intuition (database)",
  () => {
    let pool: pg.Pool;
    let db: ReturnType<typeof drizzle>;
    let app: Awaited<ReturnType<typeof buildApp>>;
    const run = randomUUID().slice(0, 8);
    const savedEnv = { ...process.env };

    async function createUser(name: string) {
      const email = `projchain-${name}-${run}@test.local`;
      await seedUsers(db, [{ email, role: "student", password: seedPassword, fullName: `${name} ${run}` }]);
      const [row] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      return row!;
    }

    function call(
      user: { id: string },
      method: "GET" | "POST" | "PUT" | "DELETE",
      url: string,
      payload?: Record<string, unknown>,
    ) {
      return app.inject({
        method,
        url,
        headers: { authorization: `Bearer ${app.jwt.sign({ sub: user.id })}` },
        ...(payload ? { payload } : {}),
      });
    }

    async function createProject(owner: { id: string }) {
      const res = await call(owner, "POST", "/projects", {
        title: `Chain project ${randomUUID().slice(0, 6)}`,
        summary: "A project whose +1s go on Intuition.",
      });
      expect(res.statusCode).toBe(201);
      return (JSON.parse(res.payload) as ProjectResponse).item;
    }

    async function voteId(projectId: string, voterId: string) {
      const [row] = await db
        .select({ id: projectVotes.id })
        .from(projectVotes)
        .where(and(eq(projectVotes.projectId, projectId), eq(projectVotes.voterId, voterId)));
      return row!.id;
    }

    async function attestations(sourceId: string) {
      return db
        .select()
        .from(memberAttestations)
        .where(
          and(eq(memberAttestations.sourceType, "project_vote"), eq(memberAttestations.sourceId, sourceId)),
        );
    }

    async function termsEvent(projectId: string) {
      const [row] = await db
        .select()
        .from(outboxEvents)
        .where(and(eq(outboxEvents.eventType, PROJECT_TERMS_EVENT), eq(outboxEvents.aggregateId, projectId)));
      return row ?? null;
    }

    beforeAll(async () => {
      pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
      db = drizzle(pool);
      await ensureMigrated(process.env.DATABASE_URL!);
      app = await buildApp({ pool, evaluateModeration: async () => false });
      Object.assign(process.env, SIGNING_ENV);
      delete process.env.INTUITION_NETWORK_ID;
      delete process.env.INTUITION_PROJECT_VOTES_ENABLED;
    });

    afterAll(async () => {
      process.env = savedEnv;
      await app.close();
      await pool.end();
    });

    it("queues the voter's deposit and the project terms at the first +1", async () => {
      const owner = await createUser("owner");
      const bob = await createUser("bob");
      const project = await createProject(owner);
      const terms = projectTerms({ profileOrigin: ORIGIN, projectId: project.id, ownerId: owner.id });

      const res = await call(bob, "PUT", `/projects/${project.id}/vote`);
      const state = JSON.parse(res.payload) as ProjectVoteResponse;
      expect(state.viewerVoteSignature).toEqual({ status: "pending" });

      const rows = await attestations(await voteId(project.id, bob.id));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ action: "deposit", status: "pending", termId: terms.claim.id });
      expect((await termsEvent(project.id))?.processedAt).toBeNull();

      const fake = fakeIntuitionChain();
      const published = await processProjectEvents(db, fake.chain, {
        profileOrigin: ORIGIN,
        onlyIds: [project.id],
      });
      expect(published.published).toBe(1);
      expect(fake.terms.has(terms.project.id)).toBe(true);
      expect(fake.terms.has(terms.claim.id)).toBe(true);
      const [saved] = await db.select().from(projects).where(eq(projects.id, project.id));
      expect(saved?.claimTripleId).toBe(terms.claim.id);
      expect(saved?.termsTxHash).toMatch(/^0x[0-9a-f]{64}$/);
      // Already queued: publishing does not queue a second deposit.
      expect(await attestations(await voteId(project.id, bob.id))).toHaveLength(1);

      const page = await call(bob, "GET", `/projects/${project.id}`);
      const item = (JSON.parse(page.payload) as ProjectResponse).item;
      expect(item.proof).toMatchObject({ network: "intuition-testnet", claimTripleId: terms.claim.id });
      expect(item.viewerVoteSignature).toEqual({ status: "pending" });

      // A second +1 on a project with terms does not reopen the event.
      const carol = await createUser("carol");
      await call(carol, "PUT", `/projects/${project.id}/vote`);
      expect((await termsEvent(project.id))?.processedAt).not.toBeNull();
    });

    it("cancels an unsigned deposit on withdrawal and on project deletion", async () => {
      const owner = await createUser("owner2");
      const dan = await createUser("dan");
      const eve = await createUser("eve");
      const project = await createProject(owner);

      await call(dan, "PUT", `/projects/${project.id}/vote`);
      const danVote = await voteId(project.id, dan.id);
      expect((await call(dan, "DELETE", `/projects/${project.id}/vote`)).statusCode).toBe(204);
      expect((await attestations(danVote)).map((row) => row.status)).toEqual(["cancelled"]);

      await call(eve, "PUT", `/projects/${project.id}/vote`);
      const eveVote = await voteId(project.id, eve.id);
      expect((await call(owner, "DELETE", `/projects/${project.id}`)).statusCode).toBe(204);
      expect((await attestations(eveVote)).map((row) => row.status)).toEqual(["cancelled"]);

      const fake = fakeIntuitionChain();
      const result = await processProjectEvents(db, fake.chain, {
        profileOrigin: ORIGIN,
        onlyIds: [project.id],
      });
      expect(result.skippedDeleted).toBe(1);
      expect(fake.calls.atoms).toHaveLength(0);
    });

    it("keeps +1s in Postgres when INTUITION_PROJECT_VOTES_ENABLED=false", async () => {
      process.env.INTUITION_PROJECT_VOTES_ENABLED = "false";
      try {
        const owner = await createUser("owner3");
        const fay = await createUser("fay");
        const project = await createProject(owner);
        const res = await call(fay, "PUT", `/projects/${project.id}/vote`);
        expect(JSON.parse(res.payload)).toMatchObject({ voteCount: 1, viewerHasVoted: true });
        expect(JSON.parse(res.payload).viewerVoteSignature).toBeUndefined();
        expect(await attestations(await voteId(project.id, fay.id))).toHaveLength(0);
        expect(await termsEvent(project.id)).toBeNull();
      } finally {
        delete process.env.INTUITION_PROJECT_VOTES_ENABLED;
      }
    });
  },
);
