/** "You can help here" (Docs/product/help-requests.md). */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import type { HelpSuggestionsResponse } from "@allaboard/types";
import type { AppDatabase } from "../db/client";
import {
  certifications,
  helpRequests,
  mentorSubjects,
  missionSkillAlerts,
  projectContributors,
  projectContributorSkills,
  projects,
  projectSkills,
  responses,
  skills,
  subjects,
} from "../db/schema";
import { loadHelper, matchingTopics, SUGGESTION_MAX_AGE_DAYS, type Helper } from "../lib/help-suggestions";
import { openMissionWorld, type MissionWorld, type User } from "../test/missions-harness";

const subject = (slug: string, name = slug) => ({ id: slug, slug, name });
const helper = (known: [slug: string, label: string][], chosen: string[] = []): Helper => ({
  skills: known.map(([slug, label]) => ({ slug, label })),
  subjects: chosen.map((slug) => subject(slug)),
  catalogue: [
    subject("rails", "Rails"),
    subject("ruby", "Ruby"),
    subject("git-github", "Git & GitHub"),
    subject("bases-de-donnees", "Bases de données"),
    subject("css"),
  ],
});
const topics = (who: Helper, tags: string[], subjectId: string | null = null) =>
  matchingTopics({ tags, subjectId }, who);

describe("why a request is suggested", () => {
  const rails = helper([["ruby-on-rails", "Ruby on Rails"]]);

  it("reads the tags, whole or among their words", () => {
    for (const tag of ["ruby-on-rails", "Ruby on Rails", "rails", " Rails 8 ", "RUBY"]) {
      expect(topics(rails, [tag])).toEqual(["Ruby on Rails"]);
    }
    expect(topics(helper([["sql", "SQL"]]), ["sql-injection"])).toEqual(["SQL"]);
    expect(topics(helper([["nodejs", "Node.js"]]), ["node.js"])).toEqual(["Node.js"]);
    // Neither part of a word, nor a word that says nothing.
    for (const tag of ["trails", "on", "react", ""]) expect(topics(rails, [tag])).toEqual([]);
  });

  it("reads the subject, by name for a skill, and as chosen by a mentor", () => {
    expect(topics(rails, [], "rails")).toEqual(["Ruby on Rails"]);
    expect(topics(helper([["git", "Git"]]), [], "git-github")).toEqual(["Git"]);
    expect(topics(rails, [], "css")).toEqual([]);
    const mentor = helper([["git", "Git"]], ["css"]);
    expect(topics(mentor, ["git"], "css")).toEqual(["Git", "css"]);
    // A tag is enough for a subject too.
    expect(topics(mentor, ["css-grid"])).toEqual(["css"]);
    expect(topics(mentor, [], "ruby")).toEqual([]);
  });
});

describe.skipIf(!process.env.DATABASE_URL)("help suggestions (database)", () => {
  let world: MissionWorld;
  let alice: User;
  let bob: User;
  /** In the slugs, labels and tags: other test files share the database. */
  const run = `x${randomUUID().slice(0, 7)}`;
  const requestIds: string[] = [];
  const projectIds: string[] = [];
  const subjectIds: string[] = [];
  const skillIds: Record<string, string> = {};

  beforeAll(async () => {
    world = await openMissionWorld();
    for (const name of ["react", "docker", "git", "sql", "old"]) {
      const [row] = await world.db
        .insert(skills)
        .values({ slug: `${name}${run}`, label: `${name} ${run}`, active: name !== "old" })
        .returning({ id: skills.id });
      skillIds[name] = row!.id;
    }
    for (const name of ["css", `git${run}-github`]) {
      const [row] = await world.db
        .insert(subjects)
        .values({ name: `${name} ${run}`, slug: `${name}-${run}` })
        .returning({ id: subjects.id });
      subjectIds.push(row!.id);
    }
  }, 60_000);
  const clear = () => world.db.delete(helpRequests).where(inArray(helpRequests.id, requestIds));
  beforeEach(async () => {
    if (requestIds.length > 0) await clear();
    alice = await world.user("alice");
    bob = await world.user("bob");
  });
  afterAll(async () => {
    if (!world) return;
    if (requestIds.length > 0) await clear();
    if (projectIds.length > 0) await world.db.delete(projects).where(inArray(projects.id, projectIds));
    await world.db.delete(mentorSubjects).where(inArray(mentorSubjects.subjectId, subjectIds));
    await world.db.delete(certifications).where(inArray(certifications.skillId, Object.values(skillIds)));
    await world.db.delete(skills).where(inArray(skills.id, Object.values(skillIds)));
    await world.db.delete(subjects).where(inArray(subjects.id, subjectIds));
    await world.close();
  });

  const tag = (name: string) => `${name}${run}`;
  async function ask(
    name: string,
    values: Partial<typeof helpRequests.$inferInsert> = {},
    author = bob,
  ) {
    const [row] = await world.db
      .insert(helpRequests)
      .values({ title: `${name} ${randomUUID()}`, authorId: author.id, ...values })
      .returning({ id: helpRequests.id });
    requestIds.push(row!.id);
    return row!.id;
  }
  const follow = (user: User, name: string) =>
    world.db.insert(missionSkillAlerts).values({ userId: user.id, skillId: skillIds[name]! });
  const suggestions = (user: User, query = "") =>
    world.ok<HelpSuggestionsResponse>(world.call(user, "GET", `/me/help-suggestions${query}`));
  const ids = async (user: User, query = "") =>
    (await suggestions(user, query)).items.map((item) => item.request.id);

  async function project(owner: User, name: string) {
    const [row] = await world.db
      .insert(projects)
      .values({ ownerId: owner.id, title: `Map ${run}`, summary: "A map of bike lanes." })
      .returning({ id: projects.id });
    projectIds.push(row!.id);
    await world.db.insert(projectSkills).values({ projectId: row!.id, skillId: skillIds[name]! });
    return row!.id;
  }

  it("needs a session, and says when nothing is known", async () => {
    expect((await world.call(null, "GET", "/me/help-suggestions")).statusCode).toBe(401);
    await ask("react", { tags: [tag("react")] });
    expect(await suggestions(alice)).toEqual({
      items: [],
      pagination: { page: 1, limit: 15, total: 0 },
      topics: [],
    });
  });

  it("starts from what the app already knows", async () => {
    // A +1 received. One that was withdrawn, or on a retired skill, says nothing.
    await world.db.insert(certifications).values([
      { recipientId: alice.id, attesterId: bob.id, skillId: skillIds.react! },
      { recipientId: alice.id, attesterId: bob.id, skillId: skillIds.sql!, revokedAt: new Date() },
      { recipientId: alice.id, attesterId: bob.id, skillId: skillIds.old! },
    ]);
    await project(alice, "docker");
    await follow(alice, "git");
    await world.db.insert(mentorSubjects).values({ userId: alice.id, subjectId: subjectIds[0]! });
    expect((await suggestions(alice)).topics).toEqual([
      `docker ${run}`,
      `git ${run}`,
      `react ${run}`,
      `css ${run}`,
    ]);
  });

  it("finds a tag for a subject chosen by a mentor", async () => {
    await world.db.insert(mentorSubjects).values({ userId: alice.id, subjectId: subjectIds[1]! });
    const id = await ask("tagged", { tags: [tag("git")] });
    const found = (await suggestions(alice, "?limit=50")).items.find((item) => item.request.id === id);
    expect(found?.topics).toEqual([`git${run}-github ${run}`]);
  });

  it("counts the skills of a contributor, not those of the whole project", async () => {
    const id = await project(bob, "docker");
    const join = async (user: User, status: "accepted" | "pending") => {
      const [row] = await world.db
        .insert(projectContributors)
        .values({ projectId: id, userId: user.id, status })
        .returning({ id: projectContributors.id });
      await world.db
        .insert(projectContributorSkills)
        .values({ contributorId: row!.id, skillId: skillIds.react! });
    };
    const carol = await world.user("carol");
    await join(alice, "accepted");
    await join(carol, "pending");
    expect((await suggestions(alice)).topics).toEqual([`react ${run}`]);
    expect((await suggestions(carol)).topics).toEqual([]);
    await world.db.update(projects).set({ deletedAt: new Date() }).where(eq(projects.id, id));
    expect((await suggestions(alice)).topics).toEqual([]);
  });

  it("suggests open requests of others, who waits first, and says why", async () => {
    await follow(alice, "react");
    await follow(alice, "git");
    const days = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);
    const answered = await ask("answered", { tags: [tag("react")], responsesCount: 2, createdAt: days(1) });
    const waiting = await ask("waiting", { tags: ["css", tag("react").toUpperCase()], createdAt: days(3) });
    const urgent = await ask("urgent", { subjectId: subjectIds[1]!, urgent: true, createdAt: days(5) });
    const both = await ask("both", { tags: [`${tag("react")}-hooks`, tag("git")], createdAt: days(2) });
    // Not for her.
    await ask("other", { tags: [tag("docker")] });
    await ask("own", { tags: [tag("react")] }, alice);
    await ask("solved", { tags: [tag("react")], status: "resolved" });
    await ask("hidden", { tags: [tag("react")], flaggedForModeration: true });
    await ask("deleted", { tags: [tag("react")], deletedAt: new Date() });
    await ask("old", { tags: [tag("react")], createdAt: days(SUGGESTION_MAX_AGE_DAYS + 1) });
    const replied = await ask("replied", { tags: [tag("react")] });
    await world.db
      .insert(responses)
      .values({ helpRequestId: replied, body: "Try this.", authorId: alice.id });

    const result = await suggestions(alice);
    expect(result.items.map((item) => [item.request.id, item.topics])).toEqual([
      [urgent, [`git ${run}`]],
      [both, [`git ${run}`, `react ${run}`]],
      [waiting, [`react ${run}`]],
      [answered, [`react ${run}`]],
    ]);
    expect(result.pagination.total).toBe(4);
    expect(result.items[0]!.request).toMatchObject({ urgent: true, authorDisplayName: `bob ${world.run}` });
    expect(await ids(alice, "?limit=3&page=2")).toEqual([answered]);
  });

  it("leaves out who is blocked, either way", async () => {
    await follow(alice, "react");
    const id = await ask("react", { tags: [tag("react")] });
    const mine = async () => (await ids(alice)).includes(id);
    expect(await mine()).toBe(true);
    await world.ok(world.call(alice, "POST", `/users/${bob.id}/block`));
    expect(await mine()).toBe(false);
    await world.ok(world.call(alice, "DELETE", `/users/${bob.id}/block`));
    await world.ok(world.call(bob, "POST", `/users/${alice.id}/block`));
    expect(await mine()).toBe(false);
  });

  it("matches the same requests in the database and in the reasons", async () => {
    await follow(alice, "react");
    const tags = [tag("react"), ` ${tag("react")} 19`, `${tag("react")}.js`, `pre${tag("react")}`, "on", "", "é", `${tag("react")}+redux`];
    const made = await Promise.all(tags.map(async (one) => ({ one, id: await ask("tag", { tags: [one] }) })));
    const suggested = new Set(await ids(alice, "?limit=50"));
    const who = await loadHelper(world.db as unknown as AppDatabase, alice.id);
    for (const { one, id } of made) {
      const why = matchingTopics({ tags: [one], subjectId: null }, who);
      expect([one, suggested.has(id)]).toEqual([one, why.length > 0]);
    }
    expect([...suggested].filter((id) => made.some((row) => row.id === id))).toHaveLength(3);
  });
});
