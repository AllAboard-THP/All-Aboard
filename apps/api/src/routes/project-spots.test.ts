import { randomUUID } from "node:crypto";
import pg from "pg";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  MeBadgesResponse,
  MyProjectApplicationsResponse,
  ProjectResponse,
  ProjectsResponse,
  ProjectSpotsResponse,
  ProjectTeamResponse,
  ProjectVoteResponse,
  UserProjectSkillVouchesResponse,
  UserProjectsResponse,
} from "@allaboard/types";
import { buildApp } from "../app";
import {
  denylistPatterns,
  helpRequests,
  projectApplications,
  projectContributors,
  projects,
  projectSkills,
  projectSpots,
  projectSpotSkills,
  skills,
  users,
} from "../db/schema";
import {
  PROJECT_APPLICATIONS_PER_DAY,
  PROJECT_SPOTS_MAX,
  PROJECT_SPOTS_PER_DAY,
} from "../lib/project-spots";
import { PROJECT_CONTRIBUTORS_MAX } from "../lib/project-team";
import { ensureMigrated } from "../test/ensure-migrated.js";

type User = { id: string };
type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
type Body = Record<string, unknown>;

const DESCRIPTION = "Draw the home page and the map legend.";
const MESSAGE = "I draw interfaces and I ride a bike.";

describe.skipIf(!process.env.DATABASE_URL)("open spots of a project (database)", () => {
  let pool: pg.Pool;
  let db: ReturnType<typeof drizzle>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  const run = randomUUID().slice(0, 8);
  const banned = `forbidden${run}`;
  let figma: string;
  let typescript: string;

  async function createUsers<T extends string>(...names: T[]): Promise<User[]> {
    const rows = await db
      .insert(users)
      .values(
        names.map((name) => ({
          email: `spots-${name}-${run}@test.local`,
          passwordHash: null,
          role: "student" as const,
          fullName: `${name} ${run}`,
        })),
      )
      .returning({ id: users.id });
    return rows;
  }
  /** Direct insert: the daily limit on projects is not what is tested here. */
  async function createProject(owner: User, skillIds: string[] = []) {
    const [row] = await db
      .insert(projects)
      .values({ ownerId: owner.id, title: `Bike map ${run}`, summary: "A map of bike lanes." })
      .returning({ id: projects.id });
    if (skillIds.length > 0) {
      await db
        .insert(projectSkills)
        .values(skillIds.map((skillId) => ({ projectId: row!.id, skillId })));
    }
    return row!.id;
  }
  const call = (user: User | null, method: Method, url: string, payload?: Body) =>
    app.inject({
      method,
      url,
      headers: user ? { authorization: `Bearer ${app.jwt.sign({ sub: user.id })}` } : {},
      ...(payload ? { payload } : {}),
    });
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

  const open = (owner: User, id: string, more: Body = {}) =>
    call(owner, "POST", `/projects/${id}/spots`, {
      title: "Design of the home page",
      description: DESCRIPTION,
      ...more,
    });
  /** Opens a spot and returns its id. */
  async function spotOf(owner: User, id: string, more: Body = {}) {
    const { items } = await ok<ProjectSpotsResponse>(open(owner, id, more));
    return items.at(-1)!.id;
  }
  const change = (owner: User, id: string, spotId: string, body: Body) =>
    call(owner, "PATCH", `/projects/${id}/spots/${spotId}`, body);
  const apply = (member: User | null, id: string, spotId: string, message = MESSAGE) =>
    call(member, "PUT", `/projects/${id}/spots/${spotId}/application`, { message });
  const withdraw = (member: User, id: string, spotId: string) =>
    call(member, "DELETE", `/projects/${id}/spots/${spotId}/application`);
  const owned = async (owner: User, id: string) =>
    (await ok<ProjectSpotsResponse>(call(owner, "GET", `/projects/${id}/applications`))).items;
  const answer = (owner: User, id: string, applicationId: string, status: string) =>
    call(owner, "PATCH", `/projects/${id}/applications/${applicationId}`, { status });
  /** Applies, and is accepted. */
  async function joinBySpot(owner: User, id: string, member: User, more: Body = {}) {
    const spotId = await spotOf(owner, id, more);
    await ok(apply(member, id, spotId));
    const { id: applicationId } = await applicationOf(spotId, member);
    await ok(answer(owner, id, applicationId, "accepted"));
  }
  const invite = (owner: User, id: string, member: User) =>
    call(owner, "POST", `/projects/${id}/contributors`, { userId: member.id });
  const reply = (member: User, id: string, body: Body) =>
    call(member, "PATCH", `/projects/${id}/contributors/me`, body);
  async function joinByInvitation(owner: User, id: string, member: User) {
    await ok(invite(owner, id, member));
    await ok(reply(member, id, { status: "accepted" }));
  }
  const confirm = (user: User, id: string, member: User) =>
    call(user, "PATCH", `/projects/${id}/contributors/${member.id}`, { confirmed: true });

  const read = async (viewer: User | null, id: string) =>
    (await ok<ProjectResponse>(call(viewer, "GET", `/projects/${id}`))).item;
  const mine = async (member: User) =>
    (await ok<MyProjectApplicationsResponse>(call(member, "GET", "/me/project-applications")))
      .items;
  const states = async (member: User) => (await mine(member)).map((one) => one.state);
  const badges = (user: User) => ok<MeBadgesResponse>(call(user, "GET", "/me/badges"));
  const vote = (voter: User, id: string, body: Body = {}) =>
    ok<ProjectVoteResponse>(call(voter, "PUT", `/projects/${id}/vote`, body));
  const profile = async (viewer: User | null, member: User) =>
    (
      await ok<UserProjectsResponse>(call(viewer, "GET", `/users/${member.id}/projects`))
    ).items.map((one) => one.id);

  async function applicationOf(spotId: string, member: User) {
    const [row] = await db
      .select()
      .from(projectApplications)
      .where(
        and(
          eq(projectApplications.spotId, spotId),
          eq(projectApplications.applicantId, member.id),
        ),
      );
    return row!;
  }
  async function contributorOf(id: string, member: User) {
    const [row] = await db
      .select()
      .from(projectContributors)
      .where(
        and(eq(projectContributors.projectId, id), eq(projectContributors.userId, member.id)),
      );
    return row!;
  }
  const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const age = (spotId: string, days: number) =>
    db.update(projectSpots).set({ openedAt: daysAgo(days) }).where(eq(projectSpots.id, spotId));

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    db = drizzle(pool);
    await ensureMigrated(process.env.DATABASE_URL!);
    app = await buildApp({ pool, evaluateModeration: async () => true });
    await db.insert(denylistPatterns).values({ label: banned, pattern: banned });
    const rows = await db
      .insert(skills)
      .values(["Figma", "TypeScript"].map((label) => ({ label: `${label} ${run}`, slug: `${label.toLowerCase()}-${run}` })))
      .returning({ id: skills.id });
    [figma, typescript] = rows.map((row) => row.id) as [string, string];
  });
  afterAll(async () => {
    await db.delete(denylistPatterns).where(eq(denylistPatterns.label, banned));
    // Spots point to them: off the catalogue rather than deleted.
    await db
      .update(skills)
      .set({ active: false })
      .where(inArray(skills.id, [figma, typescript]));
    await app.close();
    await pool.end();
  });

  describe("opening", () => {
    it("shows the spot to everyone, with the skills wanted", async () => {
      const [alice] = (await createUsers("a-owner")) as [User];
      const id = await createProject(alice, [typescript]);
      const spotId = await spotOf(alice, id, { skillIds: [figma, figma] });
      expect((await read(null, id)).spots).toEqual([
        {
          id: spotId,
          title: "Design of the home page",
          description: DESCRIPTION,
          skills: [expect.objectContaining({ id: figma, label: `Figma ${run}` })],
          openedAt: expect.any(String),
        },
      ]);
      await ok(change(alice, id, spotId, { title: "Design", skillIds: [] }));
      expect((await read(null, id)).spots).toMatchObject([
        { title: "Design", description: DESCRIPTION, skills: [] },
      ]);
    });

    it("is for the owner only", async () => {
      const [alice, bob, carol] = (await createUsers("b-owner", "b-team", "b-other")) as [
        User,
        User,
        User,
      ];
      const id = await createProject(alice);
      await joinByInvitation(alice, id, bob);
      const spotId = await spotOf(alice, id);
      for (const user of [bob, carol]) {
        await refused(open(user, id), 403, "forbidden");
        await refused(change(user, id, spotId, { status: "closed" }), 403, "forbidden");
        await refused(call(user, "GET", `/projects/${id}/applications`), 403, "forbidden");
      }
      await refused(open(alice, randomUUID()), 404, "project_not_found");
      await refused(change(alice, id, randomUUID(), { status: "closed" }), 404, "spot_not_found");
      await refused(open(alice, id, { title: "x" }), 400, "invalid_body");
      await refused(change(alice, id, spotId, { status: "filled" }), 400, "invalid_body");
      await refused(open(alice, id, { skillIds: [randomUUID()] }), 404, "skill_not_found");
      await refused(open(alice, id, { title: `A ${banned} spot` }), 422, "content_rejected");
      await refused(
        change(alice, id, spotId, { description: `Something ${banned}` }),
        422,
        "content_rejected",
      );
      // What was refused left nothing behind.
      expect(await owned(alice, id)).toHaveLength(1);
    });

    it("stops at 3 spots, at the seats left, and at 10 a day", async () => {
      const [alice, ...others] = (await createUsers("c-owner", "c-1", "c-2", "c-3", "c-4")) as [
        User,
        ...User[],
      ];
      const id = await createProject(alice);
      for (let i = 0; i < PROJECT_SPOTS_MAX; i += 1) await spotOf(alice, id);
      await refused(open(alice, id), 409, "too_many_spots");
      const [first] = await owned(alice, id);
      await ok(change(alice, id, first!.id, { status: "closed" }));
      // Two spots are open: two seats must be left for them, and one for the next.
      for (const member of others.slice(0, 3)) await ok(invite(alice, id, member));
      await refused(open(alice, id), 409, "team_full");
      await refused(change(alice, id, first!.id, { status: "open" }), 409, "team_full");

      // Spots do not hold seats: the team can fill up, and hides them.
      await ok(invite(alice, id, others[3]!));
      const [last] = (await createUsers("c-5")) as [User];
      expect((await read(null, id)).spots).toHaveLength(2);
      await ok(invite(alice, id, last));
      expect((await read(null, id)).spots).toEqual([]);
      const [, second] = await owned(alice, id);
      const [dan] = (await createUsers("c-6")) as [User];
      await refused(apply(dan, id, second!.id), 409, "spot_not_open");

      const other = await createProject(alice);
      await db.insert(projectSpots).values(
        Array.from({ length: PROJECT_SPOTS_PER_DAY - PROJECT_SPOTS_MAX }, () => ({
          projectId: other,
          title: "Old",
          description: DESCRIPTION,
          status: "closed" as const,
        })),
      );
      await refused(open(alice, await createProject(alice)), 429, "rate_limited");
    });

    it("shows for 30 days, then again when the owner says so", async () => {
      const [alice, bob] = (await createUsers("d-owner", "d-bob")) as [User, User];
      const id = await createProject(alice);
      const spotId = await spotOf(alice, id);
      await ok(apply(bob, id, spotId));
      await age(spotId, 31);
      expect((await read(null, id)).spots).toEqual([]);
      // Who applied still waits for an answer.
      expect(await owned(alice, id)).toMatchObject([
        { state: "expired", applications: [{ message: MESSAGE }] },
      ]);
      await ok(change(alice, id, spotId, { status: "open" }));
      expect((await read(null, id)).spots).toHaveLength(1);

      await ok(change(alice, id, spotId, { status: "closed" }));
      expect(await owned(alice, id)).toMatchObject([{ state: "closed", applications: [] }]);
      expect(await states(bob)).toEqual(["closed"]);
      expect((await applicationOf(spotId, bob)).message).toBeNull();
      await db
        .update(projectSpots)
        .set({ updatedAt: daysAgo(31) })
        .where(eq(projectSpots.id, spotId));
      expect(await owned(alice, id)).toEqual([]);
    });
  });

  describe("applying", () => {
    it("is private, and can be withdrawn and sent again", async () => {
      const [alice, bob, carol] = (await createUsers("e-owner", "e-bob", "e-carol")) as [
        User,
        User,
        User,
      ];
      const id = await createProject(alice);
      const spotId = await spotOf(alice, id);
      expect((await apply(null, id, spotId)).statusCode).toBe(401);
      const { item } = await ok<ProjectResponse>(apply(bob, id, spotId));
      expect(item.spots?.[0]?.viewerApplication).toBe("pending");
      await refused(apply(bob, id, spotId), 409, "already_applied");
      for (const viewer of [null, carol, alice]) {
        const seen = JSON.stringify(await read(viewer, id));
        expect(seen).not.toContain(MESSAGE);
        expect(seen).not.toContain("viewerApplication");
      }
      expect((await badges(alice)).projectApplications).toBe(1);
      expect(await mine(bob)).toMatchObject([
        { state: "pending", message: MESSAGE, unseen: false, spot: { id: spotId } },
      ]);

      expect((await withdraw(bob, id, spotId)).statusCode).toBe(204);
      expect((await applicationOf(spotId, bob)).message).toBeNull();
      expect([await owned(alice, id), await mine(bob)]).toMatchObject([[{ applications: [] }], []]);
      await refused(withdraw(bob, id, spotId), 404, "application_not_found");
      await ok(apply(bob, id, spotId, "Hello again, still interested."));
      expect((await owned(alice, id))[0]!.applications).toMatchObject([
        { message: "Hello again, still interested.", applicant: { id: bob.id } },
      ]);
    });

    it("is refused to the team, the invited, the blocked, and after a no", async () => {
      const [alice, bob, carol, dan, erin] = (await createUsers(
        "f-owner",
        "f-team",
        "f-invited",
        "f-blocked",
        "f-declined",
      )) as [User, User, User, User, User];
      const id = await createProject(alice);
      await joinByInvitation(alice, id, bob);
      await ok(invite(alice, id, carol));
      const spotId = await spotOf(alice, id);
      await refused(apply(alice, id, spotId), 400, "own_project");
      await refused(apply(bob, id, spotId), 409, "already_contributor");
      await refused(apply(carol, id, spotId), 409, "already_invited");
      await refused(apply(dan, id, spotId, "Hi"), 400, "invalid_body");
      await refused(apply(dan, id, spotId, `This is ${banned}`), 422, "content_rejected");
      await refused(apply(dan, id, randomUUID()), 404, "spot_not_found");

      await ok(apply(dan, id, spotId));
      await ok(call(alice, "POST", `/users/${dan.id}/block`));
      expect((await applicationOf(spotId, dan)).status).toBe("withdrawn");
      await refused(apply(dan, id, spotId), 403, "blocked");

      await ok(apply(erin, id, spotId));
      const { id: applicationId } = await applicationOf(spotId, erin);
      await ok(answer(alice, id, applicationId, "declined"));
      expect((await read(erin, id)).spots?.[0]?.viewerApplication).toBe("declined");
      await refused(apply(erin, id, spotId), 409, "application_declined");
      expect((await applicationOf(spotId, erin)).message).toBeNull();
    });

    it("stops at 10 applications a day", async () => {
      const [alice, bob] = (await createUsers("g-owner", "g-bob")) as [User, User];
      const id = await createProject(alice);
      const rows = await db
        .insert(projectSpots)
        .values(
          Array.from({ length: PROJECT_APPLICATIONS_PER_DAY }, () => ({
            projectId: id,
            title: "Old",
            description: DESCRIPTION,
            status: "closed" as const,
            openedAt: daysAgo(2),
          })),
        )
        .returning({ id: projectSpots.id });
      await db.insert(projectApplications).values(
        rows.map((row) => ({ spotId: row.id, applicantId: bob.id, status: "withdrawn" as const })),
      );
      await refused(apply(bob, id, await spotOf(alice, id)), 429, "rate_limited");
    });
  });

  describe("answering", () => {
    it("accepting fills the spot, tells everyone, and withdraws the +1", async () => {
      const [alice, bob, carol] = (await createUsers("h-owner", "h-bob", "h-carol")) as [
        User,
        User,
        User,
      ];
      const id = await createProject(alice, [figma]);
      const design = await spotOf(alice, id, { skillIds: [figma, typescript] });
      const code = await spotOf(alice, id, { title: "Code" });
      await vote(bob, id);
      await ok(apply(bob, id, design));
      await ok(apply(bob, id, code));
      await ok(apply(carol, id, design));
      const { id: applicationId } = await applicationOf(design, bob);
      await refused(answer(bob, id, applicationId, "accepted"), 403, "forbidden");
      await refused(answer(alice, id, randomUUID(), "accepted"), 404, "application_not_found");
      // The other spot stays open, without Bob.
      const left = await ok<ProjectSpotsResponse>(answer(alice, id, applicationId, "accepted"));
      expect(left.items).toMatchObject([{ id: code, applications: [] }]);
      await refused(answer(alice, id, applicationId, "declined"), 409, "application_not_pending");
      await refused(change(alice, id, design, { title: "Other" }), 409, "spot_filled");

      const item = await read(bob, id);
      expect(item.voteCount).toBe(0);
      // Only the skills of the project can be ticked.
      expect(item.viewerContributionSkillIds).toEqual([figma]);
      expect([item.contributors, item.newContributors.map((one) => one.id)]).toEqual([
        [],
        [bob.id],
      ]);
      await refused(call(bob, "PUT", `/projects/${id}/vote`, {}), 400, "self_vote");

      expect(await states(bob)).toEqual(["accepted"]);
      expect(await states(carol)).toEqual(["filled"]);
      expect((await applicationOf(design, carol)).message).toBeNull();
      for (const member of [bob, carol]) {
        expect((await badges(member)).projectAnswers).toBe(1);
        await ok(call(member, "POST", "/me/project-applications/seen"));
        expect((await badges(member)).projectAnswers).toBe(0);
        expect((await mine(member))[0]!.unseen).toBe(false);
      }
      expect((await badges(alice)).projectApplications).toBe(0);
    });

    it("only takes an application of the last 30 days", async () => {
      const [alice, bob] = (await createUsers("i-owner", "i-bob")) as [User, User];
      const id = await createProject(alice);
      const spotId = await spotOf(alice, id);
      await ok(apply(bob, id, spotId));
      const { id: applicationId } = await applicationOf(spotId, bob);
      await db
        .update(projectApplications)
        .set({ appliedAt: daysAgo(31) })
        .where(eq(projectApplications.id, applicationId));
      await refused(answer(alice, id, applicationId, "accepted"), 409, "application_not_pending");
      expect((await owned(alice, id))[0]!.applications).toEqual([]);
      expect((await badges(alice)).projectApplications).toBe(0);
      expect(await states(bob)).toEqual(["expired"]);
      await ok(apply(bob, id, spotId));
      expect(await states(bob)).toEqual(["pending"]);
    });

    it("two answers for the last seat: one gets it", async () => {
      const [alice, bob, carol, ...team] = (await createUsers(
        "j-owner",
        "j-bob",
        "j-carol",
        "j-1",
        "j-2",
        "j-3",
      )) as [User, User, User, ...User[]];
      const id = await createProject(alice);
      const spots = [await spotOf(alice, id), await spotOf(alice, id)];
      await ok(apply(bob, id, spots[0]!));
      await ok(apply(carol, id, spots[1]!));
      for (const member of team) await joinByInvitation(alice, id, member);
      const [late] = (await createUsers("j-4")) as [User];
      await joinByInvitation(alice, id, late);
      const ids = [
        (await applicationOf(spots[0]!, bob)).id,
        (await applicationOf(spots[1]!, carol)).id,
      ];
      const codes = await Promise.all(
        ids.map(async (one) => (await answer(alice, id, one, "accepted")).statusCode),
      );
      expect(codes.sort()).toEqual([200, 409]);
      const team5 = await ok<ProjectTeamResponse>(call(alice, "GET", `/projects/${id}/contributors`));
      expect(team5.seats).toEqual({ taken: PROJECT_CONTRIBUTORS_MAX, max: PROJECT_CONTRIBUTORS_MAX });
    });

    it("an invitation sent meanwhile holds the seat, and closes the application", async () => {
      const [alice, bob, carol] = (await createUsers("k-owner", "k-bob", "k-carol")) as [
        User,
        User,
        User,
      ];
      const id = await createProject(alice);
      const spotId = await spotOf(alice, id);
      await ok(apply(bob, id, spotId));
      await ok(apply(carol, id, spotId));
      await joinByInvitation(alice, id, bob);
      expect((await applicationOf(spotId, bob)).status).toBe("withdrawn");
      // The spot is still open for someone else.
      expect((await owned(alice, id))[0]!.applications).toMatchObject([
        { applicant: { id: carol.id } },
      ]);
      await ok(invite(alice, id, carol));
      const { id: applicationId } = await applicationOf(spotId, carol);
      await ok(answer(alice, id, applicationId, "accepted"));
      expect((await contributorOf(id, carol)).status).toBe("accepted");
      // Invited, but it is the application that was accepted.
      expect((await read(null, id)).newContributors.map((one) => one.id)).toEqual([carol.id]);
    });

    it("deleting the project takes the applications away", async () => {
      const [alice, bob] = (await createUsers("l-owner", "l-bob")) as [User, User];
      const id = await createProject(alice);
      const spotId = await spotOf(alice, id);
      await ok(apply(bob, id, spotId));
      await ok(call(alice, "DELETE", `/projects/${id}`));
      expect((await applicationOf(spotId, bob)).message).toBeNull();
      expect(await mine(bob)).toEqual([]);
      expect([(await badges(alice)).projectApplications, (await badges(bob)).projectAnswers]).toEqual(
        [0, 0],
      );
    });
  });

  describe("has contributed", () => {
    const vouches = async (member: User) =>
      (
        await ok<UserProjectSkillVouchesResponse>(
          call(null, "GET", `/users/${member.id}/project-skill-vouches`),
        )
      ).items.length;

    it("gives no credit before, and all of it after", async () => {
      const [alice, bob, dan, erin] = (await createUsers("m-owner", "m-bob", "m-dan", "m-erin")) as [
        User,
        User,
        User,
        User,
      ];
      const id = await createProject(alice, [figma]);
      await joinBySpot(alice, id, bob, { skillIds: [figma] });
      expect((await vote(dan, id, { skillIds: [figma] })).viewerVoteMissingIds).toEqual([]);

      // On the team, for them and for the page, without credit.
      expect([await profile(null, bob), await profile(dan, bob)]).toEqual([[], []]);
      expect(await profile(bob, bob)).toEqual([id]);
      expect(await vouches(bob)).toBe(0);
      expect((await contributorOf(id, bob)).termsRequestedAt).toBeNull();
      await ok(
        call(bob, "POST", "/help-requests", {
          title: `Legend of the map ${run}`,
          body: "How do I draw it?",
          projectId: id,
        }),
      );

      for (const user of [bob, dan]) await refused(confirm(user, id, bob), 403, "forbidden");
      await refused(confirm(alice, id, dan), 404, "contributor_not_found");
      const team = await ok<ProjectTeamResponse>(confirm(alice, id, bob));
      expect(team.items).toMatchObject([
        { confirmed: true, application: { spotTitle: "Design of the home page", message: MESSAGE } },
      ]);
      const { confirmedAt } = await contributorOf(id, bob);
      await ok(confirm(alice, id, bob));
      expect((await contributorOf(id, bob)).confirmedAt).toEqual(confirmedAt);

      const item = await read(dan, id);
      expect([item.contributors.map((one) => one.id), item.newContributors]).toEqual([
        [bob.id],
        [],
      ]);
      expect(await profile(null, bob)).toEqual([id]);
      // A +1 never extends by itself.
      expect([item.viewerVoteMissingIds, await vouches(bob)]).toEqual([[bob.id], 0]);
      await vote(dan, id, { includeTeam: true });
      expect(await vouches(bob)).toBe(1);
      expect((await contributorOf(id, bob)).termsRequestedAt).not.toBeNull();
      expect((await vote(erin, id)).viewerVoteMissingIds).toEqual([]);
    });

    it("comes with an invitation, and stays when they come back", async () => {
      const [alice, bob, carol] = (await createUsers("n-owner", "n-bob", "n-carol")) as [
        User,
        User,
        User,
      ];
      const id = await createProject(alice);
      await joinByInvitation(alice, id, bob);
      expect((await contributorOf(id, bob)).confirmedAt).not.toBeNull();
      await ok(reply(bob, id, { status: "left" }));
      // They asked: the 30 days after a departure do not apply.
      await joinBySpot(alice, id, bob);
      expect((await read(null, id)).contributors.map((one) => one.id)).toEqual([bob.id]);

      await joinBySpot(alice, id, carol);
      const { items } = await ok<ProjectTeamResponse>(
        call(alice, "GET", `/projects/${id}/contributors`),
      );
      const row = items.find((one) => one.person.id === carol.id);
      expect(row).toMatchObject({ confirmed: false, application: { message: MESSAGE } });
      await ok(reply(carol, id, { status: "left" }));
      const messages = await db
        .select({ message: projectApplications.message })
        .from(projectApplications)
        .where(eq(projectApplications.applicantId, carol.id));
      expect(messages).toEqual([{ message: null }]);
      // Never credited: an ordinary member again, who can give a +1.
      expect((await vote(carol, id)).voteCount).toBe(1);
    });

    it("hides what members wrote from an admin", async () => {
      const [alice, bob, admin] = (await createUsers("o-owner", "o-bob", "o-admin")) as [
        User,
        User,
        User,
      ];
      await db.update(users).set({ role: "admin" }).where(eq(users.id, admin.id));
      const id = await createProject(alice);
      await joinBySpot(alice, id, bob);
      const res = await call(admin, "GET", `/projects/${id}/contributors`);
      expect(res.payload).not.toContain(MESSAGE);
      await refused(confirm(admin, id, bob), 403, "forbidden");
      await refused(call(admin, "GET", `/projects/${id}/applications`), 403, "forbidden");
    });
  });

  describe("in the hub", () => {
    /** Hub lists narrowed to a skill of this run: other suites fill the hub too. */
    const list = (viewer: User, query: string) =>
      ok<ProjectsResponse>(call(viewer, "GET", `/projects?${query}`));
    const ids = async (viewer: User, query: string) =>
      (await list(viewer, query)).items.map((one) => one.id);
    async function newSkill(name: string) {
      const [row] = await db
        .insert(skills)
        .values({ slug: `${name}-${run}`, label: `${name} ${run}` })
        .returning({ id: skills.id, slug: skills.slug });
      return row!;
    }
    const insertSpots = (projectId: string, count: number) =>
      db
        .insert(projectSpots)
        .values(
          Array.from({ length: count }, (_, n) => ({
            projectId,
            title: `Spot ${n}`,
            description: DESCRIPTION,
          })),
        )
        .returning({ id: projectSpots.id });

    it("finds projects by the skill their spots want, with sort, help and page", async () => {
      const [alice, bob, voter] = (await createUsers("p-owner", "p-bob", "p-voter")) as [
        User,
        User,
        User,
      ];
      const [used, wanted] = [await newSkill("hub-used"), await newSkill("hub-wanted")];
      // Uses the skill but wants another one, wants it twice, wants it.
      const uses = await createProject(alice, [wanted.id]);
      const twice = await createProject(alice, [used.id]);
      const once = await createProject(bob);
      await spotOf(alice, uses, { title: "Tests", skillIds: [used.id] });
      await spotOf(alice, twice, { title: "Design", skillIds: [wanted.id] });
      await spotOf(alice, twice, { title: "Logo", skillIds: [wanted.id, used.id] });
      await spotOf(alice, twice, { title: "Words" });
      await spotOf(bob, once, { title: "Icons", skillIds: [wanted.id] });
      for (const [n, id] of [once, twice, uses].entries()) {
        await db
          .update(projects)
          .set({ createdAt: new Date(Date.now() - n * 60_000) })
          .where(eq(projects.id, id));
      }
      await vote(voter, twice);

      // Without the filter, `skill` is still a skill of the project.
      expect(await ids(voter, `skill=${wanted.slug}`)).toEqual([uses]);
      const found = await list(voter, `spots=1&skill=${wanted.slug}`);
      expect(found.items.map((one) => one.id)).toEqual([once, twice]);
      expect(found.items[1]!.openSpots).toEqual([
        { id: expect.any(String), title: "Design", skills: [expect.objectContaining(wanted)] },
        {
          id: expect.any(String),
          title: "Logo",
          skills: [expect.objectContaining(used), expect.objectContaining(wanted)],
        },
        { id: expect.any(String), title: "Words", skills: [] },
      ]);
      expect(JSON.stringify(found)).not.toContain(DESCRIPTION);
      expect(await ids(voter, `spots=1&skill=${wanted.id}&sort=top`)).toEqual([twice, once]);
      expect(await ids(voter, `spots=1&skill=${wanted.slug}&page=2`)).toEqual([]);
      expect(await ids(voter, `spots=1&skill=unknown-${run}`)).toEqual([]);
      expect((await call(voter, "GET", "/projects?spots=yes")).statusCode).toBe(400);

      expect(await ids(voter, `spots=1&help=1&skill=${wanted.slug}`)).toEqual([]);
      await db.insert(helpRequests).values({
        authorId: alice.id,
        projectId: twice,
        title: `Call ${run}`,
        body: DESCRIPTION,
      });
      expect(await ids(voter, `spots=1&help=1&skill=${wanted.slug}`)).toEqual([twice]);

      // Any skill: every project listed has a spot to show.
      const any = await list(voter, "spots=1");
      expect(any.items.length).toBeGreaterThan(0);
      expect(any.items.every((one) => one.openSpots.length > 0)).toBe(true);
    });

    it("leaves out spots nobody can take, on every read", async () => {
      const [alice, ...members] = (await createUsers(
        "q-owner",
        ...Array.from({ length: PROJECT_CONTRIBUTORS_MAX }, (_, n) => `q-${n}`),
      )) as [User, ...User[]];
      const skill = await newSkill("hub-seat");
      const id = await createProject(alice, [skill.id]);
      const [first, second, third] = await insertSpots(id, 3);
      /** Titles on the card, on the profile and on the page; the filter must agree. */
      async function shown() {
        const [card] = (await list(alice, `skill=${skill.slug}`)).items;
        const profile = await ok<UserProjectsResponse>(
          call(null, "GET", `/users/${alice.id}/projects`),
        );
        const page = await read(null, id);
        const titles = card!.openSpots.map((one) => one.title).sort();
        expect(profile.items[0]!.openSpots).toEqual(card!.openSpots);
        expect(page.openSpots).toEqual(card!.openSpots);
        expect(page.spots!.map((one) => one.title).sort()).toEqual(titles);
        await db
          .insert(projectSpotSkills)
          .values([first, second, third].map((spot) => ({ spotId: spot!.id, skillId: skill.id })))
          .onConflictDoNothing();
        expect(await ids(alice, `spots=1&skill=${skill.slug}`)).toEqual(titles.length ? [id] : []);
        return titles;
      }
      expect(await shown()).toEqual(["Spot 0", "Spot 1", "Spot 2"]);
      await age(first!.id, 31);
      await db.update(projectSpots).set({ status: "filled" }).where(eq(projectSpots.id, second!.id));
      expect(await shown()).toEqual(["Spot 2"]);

      // Invitations waiting take seats, until they expire.
      await db
        .insert(projectContributors)
        .values(members.map((member) => ({ projectId: id, userId: member.id })));
      expect(await shown()).toEqual([]);
      await db
        .update(projectContributors)
        .set({ invitedAt: daysAgo(31) })
        .where(eq(projectContributors.userId, members[0]!.id));
      expect(await shown()).toEqual(["Spot 2"]);

      await db.update(projectSpots).set({ status: "closed" }).where(eq(projectSpots.id, third!.id));
      expect(await shown()).toEqual([]);
    });

    it("forgets a deleted project", async () => {
      const [alice] = (await createUsers("r-owner")) as [User];
      const skill = await newSkill("hub-deleted");
      const id = await createProject(alice);
      await spotOf(alice, id, { skillIds: [skill.id] });
      expect(await ids(alice, `spots=1&skill=${skill.slug}`)).toEqual([id]);
      await ok(call(alice, "DELETE", `/projects/${id}`));
      expect(await ids(alice, `spots=1&skill=${skill.slug}`)).toEqual([]);
    });
  });
});
