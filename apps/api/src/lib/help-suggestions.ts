import { and, asc, count, desc, eq, gt, isNull, ne, sql, type SQL } from "drizzle-orm";

import { isUuid } from "../auth/passkey/config.js";
import type { AppDatabase } from "../db/client.js";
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
  userBlocks,
} from "../db/schema.js";
import { openRequests } from "./feed-query.js";

/**
 * "You can help here" (Docs/product/help-requests.md): open requests that match
 * what the app already knows about a member. Nothing to declare, no score.
 */

/** An older question rarely waits for an answer. */
export const SUGGESTION_MAX_AGE_DAYS = 90;
/** Words of a slug that say nothing by themselves ("ruby-on-rails"). */
const EMPTY_WORDS = new Set(["on", "of", "and", "the", "for", "de", "du", "des", "et", "la", "le"]);

export type KnownSkill = { slug: string; label: string };
type KnownSubject = { id: string; slug: string; name: string };
export type Helper = {
  skills: KnownSkill[];
  /** Subjects a mentor chose. */
  subjects: KnownSubject[];
  /** The whole catalogue: a subject can match a skill. */
  catalogue: KnownSubject[];
};

/** "ruby-on-rails" gives "ruby" and "rails"; "sql injection" gives "sql" and "injection". */
function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9+#]+/)
    .filter((word) => word.length > 1 && !EMPTY_WORDS.has(word));
}

/** What a tag can say to mean this skill or subject: its slug, its name, or a word of the slug. */
function keywords({ slug, label }: KnownSkill): string[] {
  return [slug.toLowerCase(), label.toLowerCase(), ...words(slug)];
}

const asTopic = (subject: KnownSubject): KnownSkill => ({ slug: subject.slug, label: subject.name });

/** The tag names the skill, whole or among its words ("sql-injection" for SQL). */
function tagMatches(tag: string, known: ReadonlySet<string>): boolean {
  return known.has(tag.trim().toLowerCase()) || words(tag).some((word) => known.has(word));
}

/** "Rails" for Ruby on Rails, "Git & GitHub" for Git. */
function subjectMatches(subject: KnownSubject, skill: KnownSkill): boolean {
  const known = new Set(words(skill.slug));
  return words(subject.slug).some((word) => known.has(word));
}

/** Skills with a +1, of their projects, or followed for missions; and the subjects of a mentor. */
export async function loadHelper(db: AppDatabase, userId: string): Promise<Helper> {
  const columns = { slug: skills.slug, label: skills.label };
  const active = eq(skills.active, true);
  const [confirmed, owned, contributed, followed, chosen, catalogue] = await Promise.all([
    db
      .selectDistinct(columns)
      .from(certifications)
      .innerJoin(skills, eq(certifications.skillId, skills.id))
      .where(and(active, eq(certifications.recipientId, userId), isNull(certifications.revokedAt))),
    db
      .selectDistinct(columns)
      .from(projectSkills)
      .innerJoin(projects, eq(projectSkills.projectId, projects.id))
      .innerJoin(skills, eq(projectSkills.skillId, skills.id))
      .where(and(active, eq(projects.ownerId, userId), isNull(projects.deletedAt))),
    db
      .selectDistinct(columns)
      .from(projectContributorSkills)
      .innerJoin(
        projectContributors,
        eq(projectContributorSkills.contributorId, projectContributors.id),
      )
      .innerJoin(projects, eq(projectContributors.projectId, projects.id))
      .innerJoin(skills, eq(projectContributorSkills.skillId, skills.id))
      .where(
        and(
          active,
          eq(projectContributors.userId, userId),
          eq(projectContributors.status, "accepted"),
          isNull(projects.deletedAt),
        ),
      ),
    db
      .selectDistinct(columns)
      .from(missionSkillAlerts)
      .innerJoin(skills, eq(missionSkillAlerts.skillId, skills.id))
      .where(and(active, eq(missionSkillAlerts.userId, userId))),
    db
      .select({ id: subjects.id, slug: subjects.slug, name: subjects.name })
      .from(mentorSubjects)
      .innerJoin(subjects, eq(mentorSubjects.subjectId, subjects.id))
      .where(eq(mentorSubjects.userId, userId))
      .orderBy(asc(subjects.name)),
    db.select({ id: subjects.id, slug: subjects.slug, name: subjects.name }).from(subjects),
  ]);
  const known = new Map(
    [...confirmed, ...owned, ...contributed, ...followed].map((skill) => [skill.slug, skill]),
  );
  return {
    skills: [...known.values()].sort((a, b) => a.label.localeCompare(b.label)),
    subjects: chosen,
    catalogue,
  };
}

/** What the suggestions start from, to say it to the member. */
export function helperTopics({ skills: known, subjects: chosen }: Helper): string[] {
  return [...new Set([...known.map((skill) => skill.label), ...chosen.map((one) => one.name)])];
}

/** Why this request is suggested: the skills and the subjects of the member it matches. */
export function matchingTopics(
  request: { tags: string[]; subjectId: string | null },
  helper: Helper,
): string[] {
  const subject = helper.catalogue.find((one) => one.id === request.subjectId);
  const tagged = (topic: KnownSkill) => {
    const known = new Set(keywords(topic));
    return request.tags.some((tag) => tagMatches(tag, known));
  };
  const bySkill = helper.skills.filter(
    (skill) => tagged(skill) || (subject !== undefined && subjectMatches(subject, skill)),
  );
  const bySubject = helper.subjects.filter(
    (one) => one.id === request.subjectId || tagged(asTopic(one)),
  );
  return [...new Set([...bySkill.map((skill) => skill.label), ...bySubject.map((one) => one.name)])];
}

const textArray = (values: string[]) =>
  sql`ARRAY[${sql.join(values.map((value) => sql`${value}`), sql`, `)}]::text[]`;

/** The same rules as {@link matchingTopics}, for the database. */
function matches(helper: Helper): SQL | undefined {
  const known = [
    ...new Set([...helper.skills, ...helper.subjects.map(asTopic)].flatMap(keywords)),
  ];
  const subjectIds = [
    ...new Set([
      ...helper.subjects.map((one) => one.id),
      ...helper.catalogue
        .filter((subject) => helper.skills.some((skill) => subjectMatches(subject, skill)))
        .map((one) => one.id),
    ]),
  ];
  const rules: SQL[] = [];
  if (subjectIds.length > 0) {
    rules.push(sql`${helpRequests.subjectId}::text = ANY(${textArray(subjectIds)})`);
  }
  if (known.length > 0) {
    rules.push(sql`EXISTS (
      SELECT 1 FROM unnest(${helpRequests.tags}) AS t
      WHERE lower(trim(t)) = ANY(${textArray(known)})
        OR regexp_split_to_array(lower(t), '[^a-z0-9+#]+') && ${textArray(known)}
    )`);
  }
  return rules.length > 0 ? sql`(${sql.join(rules, sql` OR `)})` : undefined;
}

export async function fetchHelpSuggestions(
  db: AppDatabase,
  userId: string,
  helper: Helper,
  { limit, offset }: { limit: number; offset: number },
) {
  const matching = isUuid(userId) ? matches(helper) : undefined;
  if (!matching) return { rows: [], total: 0 };
  const where = and(
    openRequests,
    matching,
    ne(helpRequests.authorId, userId),
    gt(helpRequests.createdAt, sql`now() - make_interval(days => ${SUGGESTION_MAX_AGE_DAYS})`),
    // They already answered: their turn is over.
    sql`NOT EXISTS (
      SELECT 1 FROM ${responses}
      WHERE ${responses.helpRequestId} = ${helpRequests.id} AND ${responses.authorId} = ${userId}
    )`,
    // `author_id` is text: an old row may hold a short name (migration 0049).
    sql`NOT EXISTS (
      SELECT 1 FROM ${userBlocks}
      WHERE (${userBlocks.blockerId} = ${userId}::uuid AND ${userBlocks.blockedId}::text = ${helpRequests.authorId})
        OR (${userBlocks.blockedId} = ${userId}::uuid AND ${userBlocks.blockerId}::text = ${helpRequests.authorId})
    )`,
  );
  const [rows, [total]] = await Promise.all([
    db
      .select({ helpRequest: helpRequests, subject: subjects })
      .from(helpRequests)
      .leftJoin(subjects, eq(helpRequests.subjectId, subjects.id))
      .where(where)
      // Who waits for a first reply, then urgent ones, then the newest.
      .orderBy(
        desc(sql`(${helpRequests.responsesCount} = 0)`),
        desc(helpRequests.urgent),
        desc(helpRequests.createdAt),
        desc(helpRequests.id),
      )
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(helpRequests).where(where),
  ]);
  return { rows, total: Number(total?.value ?? 0) };
}
