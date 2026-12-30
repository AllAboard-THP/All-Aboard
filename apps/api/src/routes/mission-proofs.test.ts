/** Missions, slice 4 (Docs/product/missions.md): proofs next to each application. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import type { MissionProofs, MyMissionsResponse, Skill } from "@allaboard/types";
import type { AppDatabase } from "../db/client";
import {
  certifications,
  experienceCertifications,
  missionApplications,
  missions,
  projectContributors,
  projectContributorSkills,
  projects,
  projectSkills,
  projectVoteContributors,
  projectVotes,
  projectVoteSkills,
} from "../db/schema";
import { loadMissionProofs } from "../lib/mission-proofs";
import { openMissionWorld, type MissionWorld, type User } from "../test/missions-harness";

const NOTHING = { peers: 0, projectVoters: 0, missions: 0 };

describe.skipIf(!process.env.DATABASE_URL)("missions: proofs (database)", () => {
  let world: MissionWorld;
  let sofia: User;
  let lucas: User;
  let peers: User[];
  let react: Skill;
  let css: Skill;
  let ruby: Skill;

  beforeAll(async () => {
    world = await openMissionWorld();
    sofia = await world.user("sofia", "mentor");
    lucas = await world.user("lucas", "mentor");
    peers = await Promise.all(["bob", "carol", "dan"].map((name) => world.user(name)));
    // The mission lists its skills by name: Css, React.
    [react, css, ruby] = await Promise.all([
      world.skill("react"),
      world.skill("css"),
      world.skill("ruby"),
    ]);
  }, 60_000);
  afterAll(() => world?.close());

  const plusOne = (from: User, to: User, skill: Skill, revokedAt: Date | null = null) =>
    world.db
      .insert(certifications)
      .values({ attesterId: from.id, recipientId: to.id, skillId: skill.id, revokedAt });

  /** One day apart: the newest comes first, and two rows can share a millisecond. */
  let day = 0;
  async function project(owner: User, title: string, skills: Skill[], more = {}) {
    day += 1;
    const createdAt = new Date(Date.UTC(2026, 0, day));
    const [row] = await world.db
      .insert(projects)
      .values({ ownerId: owner.id, title, summary: "A small project.", createdAt, ...more })
      .returning({ id: projects.id });
    if (skills.length > 0) {
      await world.db
        .insert(projectSkills)
        .values(skills.map((skill) => ({ projectId: row!.id, skillId: skill.id })));
    }
    return row!.id;
  }
  async function vouch(voter: User, projectId: string, skills: Skill[], revokedAt: Date | null = null) {
    const [vote] = await world.db
      .insert(projectVotes)
      .values({ projectId, voterId: voter.id, revokedAt })
      .returning({ id: projectVotes.id });
    await world.db
      .insert(projectVoteSkills)
      .values(skills.map((skill) => ({ voteId: vote!.id, skillId: skill.id })));
    return vote!.id;
  }
  /** A mission of `author` that `member` finished. */
  async function validated(author: User, member: User, skills: Skill[], values = {}, created = {}) {
    const missionId = await world.mission(author, {
      status: "completed",
      skillIds: skills.map((skill) => skill.id),
      ...values,
    });
    const [application] = await world.db
      .insert(missionApplications)
      .values({ missionId, applicantId: member.id, message: "Done.", status: "accepted" })
      .returning({ id: missionApplications.id });
    await world.db.insert(experienceCertifications).values({
      missionId,
      applicationId: application!.id,
      recipientId: member.id,
      attesterId: author.id,
      ...created,
    });
    return missionId;
  }

  /** What the author reads next to the application, by name of skill. */
  async function boardProofs(missionId: string, member: User): Promise<MissionProofs | undefined> {
    const board = await world.ok<MyMissionsResponse>(world.call(sofia, "GET", "/me/missions"));
    return board.items
      .find((one) => one.mission.id === missionId)!
      .applications.find((one) => one.applicant.id === member.id)!.proofs;
  }
  const bySkill = (proofs: MissionProofs) =>
    Object.fromEntries(
      proofs.skills.map(({ skill, ...counts }) => [skill.label.split(" ")[0], counts]),
    );

  it("counts each source apart, and people once", async () => {
    const alice = await world.user("alice");
    const [bob, carol, dan] = peers as [User, User, User];
    await plusOne(bob, alice, react);
    await plusOne(carol, alice, react);
    await plusOne(bob, alice, css);
    await plusOne(dan, alice, css, new Date()); // withdrawn
    await plusOne(dan, alice, ruby); // not wanted
    const map = await project(alice, "Bike map", [react, css]);
    await vouch(bob, map, [react]);
    await vouch(carol, map, [react], new Date()); // withdrawn
    const box = await project(alice, "Recipe box", [react]);
    await vouch(bob, box, [react]); // the same person, on another project
    await project(alice, "Blog", [ruby]);
    await project(alice, "Old map", [react], { deletedAt: new Date() });
    await validated(lucas, alice, [react, ruby], { title: "Login page" });

    const id = await world.mission(sofia, { skillIds: [react.id, css.id] });
    await world.apply(alice, id);
    const proofs = (await boardProofs(id, alice))!;
    expect(bySkill(proofs)).toEqual({
      css: { peers: 1, projectVoters: 0, missions: 0 },
      react: { peers: 2, projectVoters: 1, missions: 1 },
    });
    expect(proofs).toMatchObject({
      skillsWithPeers: 2,
      peers: 2,
      missions: { total: 1, latest: [{ title: "Login page", author: { id: lucas.id } }] },
    });
    expect(proofs.projects).toEqual({
      total: 2,
      best: [
        { id: map, title: "Bike map" },
        { id: box, title: "Recipe box" },
      ],
    });
  });

  it("shows a member the same thing before they apply", async () => {
    const erin = await world.user("erin");
    await plusOne(peers[0]!, erin, react);
    const id = await world.mission(sofia, { skillIds: [react.id, css.id] });
    const mine = (await world.read(erin, id)).viewerProofs;
    expect(mine).toMatchObject({ skillsWithPeers: 1, peers: 1 });
    await world.apply(erin, id);
    expect(await boardProofs(id, erin)).toEqual(mine);

    // Applied, author, visitor, or nothing to apply to: no need for it.
    expect((await world.read(erin, id)).viewerProofs).toBeUndefined();
    expect((await world.read(sofia, id)).viewerProofs).toBeUndefined();
    expect((await world.read(null, id)).viewerProofs).toBeUndefined();
    await world.db.update(missions).set({ status: "in_progress" }).where(eq(missions.id, id));
    expect((await world.read(peers[1]!, id)).viewerProofs).toBeUndefined();
  });

  it("never sends them to another applicant", async () => {
    const [frank, grace] = [await world.user("frank"), await world.user("grace")];
    const id = await world.mission(sofia, { skillIds: [react.id] });
    await world.apply(frank, id);
    await world.apply(grace, id);
    const own = await world.call(grace, "GET", "/me/mission-applications");
    expect(own.payload).not.toContain("proofs");
    expect(own.payload).not.toContain(frank.id);
  });

  it("keeps the 3 latest missions, a hidden one without its title, never this one", async () => {
    const hugo = await world.user("hugo");
    const at = (day: number) => ({ createdAt: new Date(Date.UTC(2026, 10, day)) });
    await validated(lucas, hugo, [], { title: "First" }, at(1));
    await validated(lucas, hugo, [react], { title: "Second" }, at(2));
    await validated(lucas, hugo, [react], { title: "Secret", hiddenAt: new Date() }, at(3));
    await validated(lucas, hugo, [react], { title: "Fourth" }, at(4));
    await validated(lucas, hugo, [react], { title: "Withdrawn" }, { ...at(5), revokedAt: new Date() });
    const id = await world.mission(sofia, { skillIds: [react.id] });
    const application = await world.join(sofia, hugo, id);
    await world.ok(world.validating(sofia, id, application));

    const proofs = (await boardProofs(id, hugo))!;
    expect(bySkill(proofs)).toEqual({ react: { ...NOTHING, missions: 3 } });
    expect(proofs.missions.total).toBe(4);
    expect(proofs.missions.latest.map((one) => (one.hidden ? "hidden" : one.title))).toEqual([
      "Fourth",
      "hidden",
      "Second",
    ]);
    expect(JSON.stringify(proofs)).not.toContain("Secret");
  });

  it("counts a project they contribute to once they are credited", async () => {
    const [ines, owner] = [await world.user("ines"), await world.user("owner")];
    const shared = await project(owner, "Shared", [react, css]);
    const [seat] = await world.db
      .insert(projectContributors)
      .values({ projectId: shared, userId: ines.id, status: "accepted" })
      .returning({ id: projectContributors.id });
    await world.db
      .insert(projectContributorSkills)
      .values({ contributorId: seat!.id, skillId: react.id });
    const id = await world.mission(sofia, { skillIds: [react.id, css.id] });
    await world.apply(ines, id);
    expect((await boardProofs(id, ines))!.projects).toEqual({ total: 0, best: [] });

    await world.db
      .update(projectContributors)
      .set({ confirmedAt: new Date() })
      .where(eq(projectContributors.id, seat!.id));
    const vote = await vouch(peers[0]!, shared, [react, css]);
    await world.db
      .insert(projectVoteContributors)
      .values({ voteId: vote, contributorId: seat!.id });
    const proofs = (await boardProofs(id, ines))!;
    expect(proofs.projects).toEqual({ total: 1, best: [{ id: shared, title: "Shared" }] });
    // Only the skill they say they worked with.
    expect(bySkill(proofs)).toEqual({ css: NOTHING, react: { ...NOTHING, projectVoters: 1 } });
  });

  it("shows all their projects when the mission wants no skill", async () => {
    const jules = await world.user("jules");
    await project(jules, "Any", []);
    await project(jules, "Other", [ruby]);
    const id = await world.mission(sofia);
    await world.apply(jules, id);
    expect(await boardProofs(id, jules)).toMatchObject({
      skills: [],
      skillsWithPeers: 0,
      projects: { total: 2, best: [{ title: "Other" }, { title: "Any" }] },
    });
  });

  it("stops once the mission is over", async () => {
    const id = await world.mission(sofia, { skillIds: [react.id] });
    await world.apply(peers[0]!, id);
    expect(await boardProofs(id, peers[0]!)).toBeDefined();
    await world.db.update(missions).set({ status: "completed" }).where(eq(missions.id, id));
    expect(await boardProofs(id, peers[0]!)).toBeUndefined();
  });

  it("asks the database the same number of questions for 2 and for 50 members", async () => {
    let queries = 0;
    const counted = drizzle(world.pool, {
      logger: { logQuery: () => void (queries += 1) },
    }) as unknown as AppDatabase;
    const members = await Promise.all(
      Array.from({ length: 50 }, (_, index) => world.user(`many-${index}`)),
    );
    for (const member of members.slice(0, 2)) {
      await project(member, "Mine", [react]);
      await validated(lucas, member, [react]);
    }
    const ask = async (some: User[]) => {
      queries = 0;
      const answers = await loadMissionProofs(
        counted,
        some.map((member) => ({ missionId: randomUUID(), memberId: member.id, skills: [react] })),
      );
      expect(answers).toHaveLength(some.length);
      expect(answers[0]).toMatchObject({ projects: { total: 1 }, missions: { total: 1 } });
      return queries;
    };
    const two = await ask(members.slice(0, 2));
    expect(await ask(members)).toBe(two);
    expect(two).toBeLessThanOrEqual(9);
  });
});
