import { randomUUID } from "node:crypto";
import pg from "pg";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  CreateHelpRequestResponse,
  HelpRequestDetailResponse,
  MeBadgesResponse,
  ProjectInvitationsResponse,
  ProjectResponse,
  ProjectTeamResponse,
  UserProjectsResponse,
} from "@allaboard/types";
import { buildApp } from "../app";
import { seedUsers } from "../db/seed";
import {
  outboxEvents,
  projectContributors,
  projects,
  projectVotes,
  users,
} from "../db/schema";
import { PROJECT_CONTRIBUTORS_MAX, PROJECT_INVITATIONS_PER_DAY } from "../lib/project-team";
import { ensureMigrated } from "../test/ensure-migrated.js";
import { PROJECT_VOTE_CHANGED, PROJECT_VOTES_PER_DAY } from "./projects";

const seedPassword =
  process.env.DEV_SEED_PASSWORD?.trim() || process.env.MVP_LOGIN_PASSWORD?.trim() || "";

type User = { id: string };

describe.skipIf(!process.env.DATABASE_URL || !seedPassword)(
  "co-contributors of a project (database)",
  () => {
    let pool: pg.Pool;
    let db: ReturnType<typeof drizzle>;
    let app: Awaited<ReturnType<typeof buildApp>>;
    const run = randomUUID().slice(0, 8);

    async function createUser(name: string, role: "student" | "admin" = "student") {
      const email = `team-${name}-${run}@test.local`;
      await seedUsers(db, [{ email, role, password: seedPassword, fullName: `${name} ${run}` }]);
      const [row] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      return row!;
    }

    /** Direct insert: the daily limit on projects is not what is tested here. */
    async function createProject(owner: User, title = "Bike map") {
      const [row] = await db
        .insert(projects)
        .values({ ownerId: owner.id, title: `${title} ${run}`, summary: "A map of bike lanes." })
        .returning({ id: projects.id });
      return row!.id;
    }

    async function call(
      user: User | null,
      method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
      url: string,
      payload?: Record<string, unknown>,
    ) {
      return app.inject({
        method,
        url,
        headers: user ? { authorization: `Bearer ${app.jwt.sign({ sub: user.id })}` } : {},
        ...(payload ? { payload } : {}),
      });
    }

    const invite = (owner: User | null, projectId: string, member: User) =>
      call(owner, "POST", `/projects/${projectId}/contributors`, { userId: member.id });
    const answer = (member: User, projectId: string, status: string) =>
      call(member, "PATCH", `/projects/${projectId}/contributors/me`, { status });
    const remove = (user: User, projectId: string, member: User) =>
      call(user, "DELETE", `/projects/${projectId}/contributors/${member.id}`);

    async function expectError(
      res: Awaited<ReturnType<typeof call>>,
      status: number,
      error: string,
    ) {
      expect([res.statusCode, JSON.parse(res.payload)]).toEqual([status, { error }]);
    }
    async function join(owner: User, projectId: string, member: User) {
      expect((await invite(owner, projectId, member)).statusCode).toBe(201);
      expect((await answer(member, projectId, "accepted")).statusCode).toBe(200);
    }
    async function readProject(viewer: User | null, id: string) {
      const res = await call(viewer, "GET", `/projects/${id}`);
      expect(res.statusCode).toBe(200);
      return (JSON.parse(res.payload) as ProjectResponse).item;
    }
    async function team(viewer: User, id: string) {
      const res = await call(viewer, "GET", `/projects/${id}/contributors`);
      expect(res.statusCode).toBe(200);
      return JSON.parse(res.payload) as ProjectTeamResponse;
    }
    const statuses = (res: ProjectTeamResponse) =>
      res.items.map((item) => [item.person.id, item.status]);
    async function setRow(
      projectId: string,
      member: User,
      values: Partial<typeof projectContributors.$inferInsert>,
    ) {
      await db
        .update(projectContributors)
        .set(values)
        .where(
          and(
            eq(projectContributors.projectId, projectId),
            eq(projectContributors.userId, member.id),
          ),
        );
    }
    const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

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

    it("the member accepts, then shows on the project and has it on their profile", async () => {
      const [alice, bob, eve] = await Promise.all(["alice", "bob", "eve"].map((n) => createUser(n)));
      const id = await createProject(alice!);

      const invited = await invite(alice!, id, bob!);
      expect(invited.statusCode).toBe(201);
      const pendingTeam = JSON.parse(invited.payload) as ProjectTeamResponse;
      expect(statuses(pendingTeam)).toEqual([[bob!.id, "pending"]]);
      expect(pendingTeam.seats).toEqual({ taken: 1, max: PROJECT_CONTRIBUTORS_MAX });

      // Private until accepted: only the invited member sees it on the page.
      for (const viewer of [null, eve!, alice!]) {
        const seen = await readProject(viewer, id);
        expect(seen.contributors).toEqual([]);
        expect(seen.viewerInvitation).toBeUndefined();
      }
      expect((await readProject(bob!, id)).viewerInvitation).toMatchObject({
        invitedAt: expect.any(String),
        expiresAt: expect.any(String),
      });
      const badges = async (user: User) =>
        (JSON.parse((await call(user, "GET", "/me/badges")).payload) as MeBadgesResponse)
          .projectInvitations;
      expect(await badges(bob!)).toBe(1);
      const list = JSON.parse(
        (await call(bob!, "GET", "/me/project-invitations")).payload,
      ) as ProjectInvitationsResponse;
      expect(list.items).toHaveLength(1);
      expect(list.items[0]).toMatchObject({
        project: { id, title: `Bike map ${run}` },
        owner: { id: alice!.id },
        viewerHasVoted: false,
      });

      const accepted = await answer(bob!, id, "accepted");
      expect(accepted.statusCode).toBe(200);
      const item = (JSON.parse(accepted.payload) as ProjectResponse).item;
      expect(item.contributors.map((p) => p.id)).toEqual([bob!.id]);
      expect(item.viewerInvitation).toBeUndefined();
      expect((await answer(bob!, id, "accepted")).statusCode).toBe(200);
      expect(await badges(bob!)).toBe(0);
      expect((await readProject(null, id)).contributors.map((p) => p.id)).toEqual([bob!.id]);

      const own = await createProject(bob!, "Bob alone");
      const profile = JSON.parse(
        (await call(null, "GET", `/users/${bob!.id}/projects`)).payload,
      ) as UserProjectsResponse;
      expect(profile.items.map((p) => [p.id, p.owner.id])).toEqual([
        [own, bob!.id],
        [id, alice!.id],
      ]);

      // Rights stay with the owner.
      await expectError(await call(bob!, "PATCH", `/projects/${id}`, { title: "Mine" }), 403, "forbidden");
      await expectError(await call(bob!, "DELETE", `/projects/${id}`), 403, "forbidden");
      await expectError(await invite(bob!, id, eve!), 403, "forbidden");
      await expectError(await call(bob!, "GET", `/projects/${id}/contributors`), 403, "forbidden");
    });

    it("refuses what an invitation cannot do", async () => {
      const [owner, member, other, admin] = await Promise.all([
        createUser("refuse-owner"),
        createUser("refuse-member"),
        createUser("refuse-other"),
        createUser("refuse-admin", "admin"),
      ]);
      const id = await createProject(owner);

      expect((await invite(null, id, member)).statusCode).toBe(401);
      await expectError(await invite(other, id, member), 403, "forbidden");
      await expectError(await invite(admin, id, member), 403, "forbidden");
      await expectError(await invite(owner, randomUUID(), member), 404, "project_not_found");
      await expectError(await invite(owner, id, { id: randomUUID() }), 404, "user_not_found");
      await expectError(await invite(owner, id, { id: "nope" }), 400, "invalid_body");
      await expectError(await invite(owner, id, owner), 400, "self_invite");

      // Nothing to answer yet, and nothing to leave.
      await expectError(await answer(member, id, "accepted"), 409, "invitation_not_pending");
      await expectError(await answer(member, id, "left"), 409, "not_contributor");
      await expectError(await answer(member, id, "pending"), 400, "invalid_body");

      expect((await invite(owner, id, member)).statusCode).toBe(201);
      await expectError(await invite(owner, id, member), 409, "already_invited");
      expect((await answer(member, id, "accepted")).statusCode).toBe(200);
      await expectError(await invite(owner, id, member), 409, "already_contributor");

      // Cancelled: the member can no longer accept, the owner can invite again.
      expect((await invite(owner, id, other)).statusCode).toBe(201);
      expect((await remove(owner, id, other)).statusCode).toBe(204);
      await expectError(await answer(other, id, "accepted"), 409, "invitation_not_pending");
      expect(statuses(await team(owner, id))).toEqual([[member.id, "accepted"]]);
      expect((await invite(owner, id, other)).statusCode).toBe(201);

      // Declined: said on the team page, and no new invitation for 30 days.
      expect((await answer(other, id, "declined")).statusCode).toBe(200);
      expect(statuses(await team(admin, id))).toEqual([
        [member.id, "accepted"],
        [other.id, "declined"],
      ]);
      await expectError(await invite(owner, id, other), 409, "invitation_declined");
      await setRow(id, other, { statusChangedAt: daysAgo(31) });
      expect(statuses(await team(owner, id))).toEqual([[member.id, "accepted"]]);
      expect((await invite(owner, id, other)).statusCode).toBe(201);
    });

    it("limits the team to 5, frees the seat of an expired invitation, and 10 invitations a day", async () => {
      const owner = await createUser("limits-owner");
      const members = await Promise.all(
        Array.from({ length: PROJECT_INVITATIONS_PER_DAY + 1 }, (_, n) => createUser(`limits-${n}`)),
      );
      const id = await createProject(owner);
      for (const member of members.slice(0, PROJECT_CONTRIBUTORS_MAX)) {
        expect((await invite(owner, id, member)).statusCode).toBe(201);
      }
      const sixth = members[PROJECT_CONTRIBUTORS_MAX]!;
      await expectError(await invite(owner, id, sixth), 409, "team_full");

      const late = members[0]!;
      await setRow(id, late, { invitedAt: daysAgo(31) });
      const expired = await team(owner, id);
      expect(expired.seats.taken).toBe(PROJECT_CONTRIBUTORS_MAX - 1);
      expect(expired.items.find((i) => i.person.id === late.id)?.status).toBe("expired");
      expect((await readProject(late, id)).viewerInvitation).toBeUndefined();
      await expectError(await answer(late, id, "accepted"), 409, "invitation_not_pending");
      expect((await invite(owner, id, sixth)).statusCode).toBe(201);
      await expectError(await invite(owner, id, late), 409, "team_full");

      // 5 sent today on this project (one was moved back in time), 5 more on another.
      const second = await createProject(owner, "Second");
      for (const member of members.slice(0, 5)) {
        expect((await invite(owner, second, member)).statusCode).toBe(201);
      }
      const third = await createProject(owner, "Third");
      await expectError(await invite(owner, third, members[6]!), 429, "rate_limited");
    });

    it("accepting withdraws the member's +1, even over the daily limit", async () => {
      const [owner, voter, other] = await Promise.all([
        createUser("vote-owner"),
        createUser("vote-voter"),
        createUser("vote-other"),
      ]);
      const id = await createProject(owner);
      const url = `/projects/${id}/vote`;
      expect((await call(voter, "PUT", url)).statusCode).toBe(200);
      expect((await call(other, "PUT", url)).statusCode).toBe(200);
      expect((await invite(owner, id, voter)).statusCode).toBe(201);
      const invitations = JSON.parse(
        (await call(voter, "GET", "/me/project-invitations")).payload,
      ) as ProjectInvitationsResponse;
      expect(invitations.items[0]!.viewerHasVoted).toBe(true);

      // The voter used all their actions of the day.
      const filler = await db
        .insert(projects)
        .values(
          Array.from({ length: PROJECT_VOTES_PER_DAY }, (_, n) => ({
            ownerId: owner.id,
            title: `Filler ${n} ${run}`,
            summary: "Something to vote for.",
          })),
        )
        .returning({ id: projects.id });
      await db
        .insert(projectVotes)
        .values(filler.map((row) => ({ projectId: row.id, voterId: voter.id })));
      await expectError(await call(voter, "DELETE", url), 429, "rate_limited");

      expect((await answer(voter, id, "accepted")).statusCode).toBe(200);
      const seen = await readProject(voter, id);
      expect([seen.voteCount, seen.viewerHasVoted]).toEqual([1, false]);
      const [vote] = await db
        .select()
        .from(projectVotes)
        .where(and(eq(projectVotes.projectId, id), eq(projectVotes.voterId, voter.id)));
      expect(vote!.revokedAt).toBeInstanceOf(Date);
      const [event] = await db
        .select()
        .from(outboxEvents)
        .where(
          and(
            eq(outboxEvents.eventType, PROJECT_VOTE_CHANGED),
            eq(outboxEvents.aggregateId, vote!.id),
          ),
        );
      expect((event!.payload as { value: number | null }).value).toBeNull();

      await expectError(await call(voter, "PUT", url), 400, "self_vote");
      await expectError(await call(owner, "PUT", url), 400, "self_vote");
    });

    it("someone who joins while they +1 ends with one or the other", async () => {
      const [owner, member] = await Promise.all([createUser("race-owner"), createUser("race-member")]);
      for (let round = 0; round < 5; round += 1) {
        const id = await createProject(owner, `Race ${round}`);
        expect((await invite(owner, id, member)).statusCode).toBe(201);
        const [vote, accept] = await Promise.all([
          call(member, "PUT", `/projects/${id}/vote`),
          answer(member, id, "accepted"),
        ]);
        expect(accept.statusCode).toBe(200);
        expect([200, 400]).toContain(vote.statusCode);
        const seen = await readProject(member, id);
        expect(seen.contributors.map((p) => p.id)).toEqual([member.id]);
        expect(seen.viewerHasVoted).toBe(false);
      }
    });

    it("leaving or being removed takes the project off the profile and unlinks help requests", async () => {
      const [owner, leaver, removed, admin] = await Promise.all([
        createUser("leave-owner"),
        createUser("leave-leaver"),
        createUser("leave-removed"),
        createUser("leave-admin", "admin"),
      ]);
      const id = await createProject(owner);
      const ask = (user: User, title: string) =>
        call(user, "POST", "/help-requests", { title: `${title} ${run}`, projectId: id });
      await expectError(await ask(leaver, "Too early"), 403, "project_not_owned");
      expect((await invite(owner, id, leaver)).statusCode).toBe(201);
      await expectError(await ask(leaver, "Only invited"), 403, "project_not_owned");
      expect((await answer(leaver, id, "accepted")).statusCode).toBe(200);
      await join(owner, id, removed);

      const asked = await ask(leaver, "Map tiles are slow");
      expect(asked.statusCode).toBe(201);
      const request = (JSON.parse(asked.payload) as CreateHelpRequestResponse).item;
      expect(request.project?.id).toBe(id);
      const ownerAsk = await ask(owner, "Review the map");
      expect((await readProject(null, id)).helpRequests).toHaveLength(2);

      expect((await answer(leaver, id, "left")).statusCode).toBe(200);
      expect((await remove(admin, id, removed)).statusCode).toBe(204);
      await expectError(await remove(owner, id, removed), 404, "contributor_not_found");
      const after = await readProject(null, id);
      expect(after.contributors).toEqual([]);
      expect(after.helpRequests!.map((r) => r.id)).toEqual([
        (JSON.parse(ownerAsk.payload) as CreateHelpRequestResponse).item.id,
      ]);
      const detail = JSON.parse(
        (await call(null, "GET", `/help-requests/${request.id}`)).payload,
      ) as HelpRequestDetailResponse;
      expect(detail.item.project).toBeUndefined();
      const profile = JSON.parse(
        (await call(null, "GET", `/users/${leaver.id}/projects`)).payload,
      ) as UserProjectsResponse;
      expect(profile.items).toEqual([]);
      await expectError(await ask(leaver, "Too late"), 403, "project_not_owned");

      // Ordinary members again: a +1 is possible. Who left waits 30 days, who was removed does not.
      expect((await call(leaver, "PUT", `/projects/${id}/vote`)).statusCode).toBe(200);
      expect(statuses(await team(owner, id))).toEqual([[leaver.id, "left"]]);
      await expectError(await invite(owner, id, leaver), 409, "invitation_declined");
      expect((await invite(owner, id, removed)).statusCode).toBe(201);
    });

    it("a block refuses invitations and cancels the pending ones, not the team", async () => {
      const [owner, teammate, invited, stranger] = await Promise.all([
        createUser("block-owner"),
        createUser("block-teammate"),
        createUser("block-invited"),
        createUser("block-stranger"),
      ]);
      const id = await createProject(owner);
      await join(owner, id, teammate);
      expect((await invite(owner, id, invited)).statusCode).toBe(201);
      // An invitation the other way round, on the invited member's own project.
      const theirs = await createProject(invited, "Theirs");
      expect((await invite(invited, theirs, owner)).statusCode).toBe(201);

      for (const member of [teammate, invited, stranger]) {
        expect((await call(member, "POST", `/users/${owner.id}/block`)).statusCode).toBe(200);
      }
      expect(statuses(await team(owner, id))).toEqual([[teammate.id, "accepted"]]);
      expect((await readProject(owner, theirs)).viewerInvitation).toBeUndefined();
      await expectError(await invite(owner, id, stranger), 403, "blocked");
      await expectError(await invite(stranger, await createProject(stranger), owner), 403, "blocked");
    });

    it("a deleted project leaves every profile and its invitations go", async () => {
      const [owner, member, invited] = await Promise.all([
        createUser("delete-owner"),
        createUser("delete-member"),
        createUser("delete-invited"),
      ]);
      const id = await createProject(owner);
      await join(owner, id, member);
      expect((await invite(owner, id, invited)).statusCode).toBe(201);
      expect((await call(owner, "DELETE", `/projects/${id}`)).statusCode).toBe(204);

      const profile = JSON.parse(
        (await call(null, "GET", `/users/${member.id}/projects`)).payload,
      ) as UserProjectsResponse;
      expect(profile.items).toEqual([]);
      const invitations = JSON.parse(
        (await call(invited, "GET", "/me/project-invitations")).payload,
      ) as ProjectInvitationsResponse;
      expect(invitations.items).toEqual([]);
      await expectError(await answer(invited, id, "accepted"), 404, "project_not_found");
      await expectError(await answer(member, id, "left"), 404, "project_not_found");
    });
  },
);
