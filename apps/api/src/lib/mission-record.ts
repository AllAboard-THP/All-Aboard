/**
 * What an author of missions has done (Docs/product/missions.md, slice 10):
 * facts anyone can check, never a score. A fact too thin to mean something is
 * left out for the public, and explained to the author alone.
 */
import { and, countDistinct, eq, gt, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { MissionAnswerTimes, MissionAuthorRecord } from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import { experienceCertifications, missionApplications, missions } from "../db/schema.js";

type Reader = Pick<AppDatabase, "select">;

/** Applications needed before an answer time means something. */
export const ANSWERS_MIN = 5;
/** An application without an answer for longer than this was left without one. */
export const UNANSWERED_AFTER_DAYS = 14;
/** A longer usual answer time is not shown. */
export const ANSWER_DAYS_MAX = 14;

const DAY_SECONDS = 24 * 60 * 60;

/** 4 applications out of 5, without fractions. */
const answeredEnough = (answered: number, received: number) => answered * 5 >= received * 4;

/**
 * Applications of the last 12 months that were answered, or left without an
 * answer. Not those of a cancelled or hidden mission, nor those withdrawn before
 * an answer, nor people who joined by invitation: there was nothing to answer.
 * Completing a mission is not an answer.
 */
export async function loadAnswerTimes(db: Reader, authorId: string): Promise<MissionAnswerTimes> {
  const wait = sql`extract(epoch from ${missionApplications.firstAnsweredAt} - ${missionApplications.appliedAt})`;
  const [row] = await db
    .select({
      received: sql<number>`count(*)::int`,
      answered: sql<number>`count(${missionApplications.firstAnsweredAt})::int`,
      // Rows without an answer have no wait: the median leaves them out.
      medianSeconds: sql<number | null>`percentile_cont(0.5) within group (order by ${wait})`,
    })
    .from(missionApplications)
    .innerJoin(missions, eq(missionApplications.missionId, missions.id))
    .where(
      and(
        eq(missions.authorId, authorId),
        ne(missions.status, "cancelled"),
        isNull(missions.hiddenAt),
        eq(missionApplications.joinedByInvitation, false),
        gt(missionApplications.appliedAt, sql`now() - interval '12 months'`),
        or(
          isNotNull(missionApplications.firstAnsweredAt),
          and(
            eq(missionApplications.status, "pending"),
            lt(
              missionApplications.appliedAt,
              sql`now() - make_interval(days => ${UNANSWERED_AFTER_DAYS})`,
            ),
          ),
        ),
      ),
    );
  const { received, answered, medianSeconds } = row!;
  const days =
    medianSeconds === null ? undefined : Math.max(1, Math.ceil(medianSeconds / DAY_SECONDS));
  const enough = answeredEnough(answered, received);
  return {
    received,
    answered,
    ...(days === undefined ? {} : { days }),
    shown:
      received >= ANSWERS_MIN && enough && days !== undefined && days <= ANSWER_DAYS_MAX,
    ...(enough ? {} : { toAnswer: Math.ceil((received * 4) / 5) - answered }),
  };
}

/** Public. Missions hidden by moderation do not count. */
export async function loadAuthorRecord(
  db: Reader,
  authorId: string,
): Promise<MissionAuthorRecord> {
  const [[validations], answers] = await Promise.all([
    db
      .select({
        people: countDistinct(experienceCertifications.recipientId),
        // Completed with nobody validated says nothing: the join leaves it out.
        completed: sql<number>`count(distinct ${missions.id}) filter (where ${missions.status} = 'completed')::int`,
      })
      .from(experienceCertifications)
      .innerJoin(missions, eq(experienceCertifications.missionId, missions.id))
      .where(
        and(
          eq(missions.authorId, authorId),
          isNull(missions.hiddenAt),
          isNull(experienceCertifications.revokedAt),
        ),
      ),
    loadAnswerTimes(db, authorId),
  ]);
  return {
    completedMissions: validations!.completed,
    validatedPeople: validations!.people,
    ...(answers.shown ? { answerDays: answers.days } : {}),
  };
}
