/** What waits for someone on missions (Docs/product/missions.md, slices 5 and 7). */
import { and, count, eq, gt, inArray, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import type { Mission, MissionApplication } from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import { experienceCertifications, missionApplications, missions } from "../db/schema.js";
import { liveMission } from "./mission-state.js";

type Reader = Pick<AppDatabase, "select">;
type Writer = Pick<AppDatabase, "update">;

export const activeValidation = and(
  eq(experienceCertifications.applicationId, missionApplications.id),
  isNull(experienceCertifications.revokedAt),
);

/** An answer the applicant did not read: yes, no, or their work validated. */
const unseenAnswer = or(
  and(
    inArray(missionApplications.status, ["accepted", "rejected"]),
    isNotNull(missionApplications.decidedAt),
    later(missionApplications.decidedAt),
  ),
  later(experienceCertifications.createdAt),
)!;

/**
 * Who learns that a mission was completed or cancelled: the applications still
 * waiting, and the participants without a validation. The query must join
 * {@link activeValidation}.
 */
export const concernedByClosing = and(
  inArray(missionApplications.status, ["pending", "accepted"]),
  isNull(experienceCertifications.id),
)!;

function later(
  date:
    | typeof missionApplications.decidedAt
    | typeof experienceCertifications.createdAt
    | typeof missions.closedAt,
): SQL {
  return or(isNull(missionApplications.seenAt), gt(date, missionApplications.seenAt))!;
}

/** Applications the author can still accept: a place is free, and the mission is not over. */
export async function countMissionApplicationsToAnswer(
  db: Reader,
  authorId: string,
): Promise<number> {
  const taken = sql`(select count(*) from ${missionApplications} as other where other.mission_id = ${missions.id} and other.status = 'accepted')`;
  const [row] = await db
    .select({ value: count() })
    .from(missionApplications)
    .innerJoin(missions, eq(missionApplications.missionId, missions.id))
    .where(
      and(
        eq(missions.authorId, authorId),
        eq(missionApplications.status, "pending"),
        liveMission(),
        isNull(missions.hiddenAt),
        sql`${taken} < ${missions.places}`,
      ),
    );
  return row?.value ?? 0;
}

/** Deliverable links the author did not validate yet. */
export async function countMissionDeliverables(db: Reader, authorId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(missionApplications)
    .innerJoin(missions, eq(missionApplications.missionId, missions.id))
    .leftJoin(experienceCertifications, activeValidation)
    .where(
      and(
        eq(missions.authorId, authorId),
        eq(missionApplications.status, "accepted"),
        isNotNull(missionApplications.deliverableUrl),
        isNull(experienceCertifications.id),
        liveMission(),
        isNull(missions.hiddenAt),
      ),
    );
  return row?.value ?? 0;
}

/** Applications of the viewer with an answer, or an ending, they have not read, by id. */
export async function unseenMissionAnswers(db: Reader, applicantId: string): Promise<Set<string>> {
  const rows = await db
    .select({ id: missionApplications.id })
    .from(missionApplications)
    .innerJoin(missions, eq(missionApplications.missionId, missions.id))
    .leftJoin(experienceCertifications, activeValidation)
    .where(
      and(
        eq(missionApplications.applicantId, applicantId),
        isNull(missions.hiddenAt),
        or(
          and(inArray(missionApplications.status, ["accepted", "rejected"]), unseenAnswer),
          and(concernedByClosing, isNotNull(missions.closedAt), later(missions.closedAt)),
        ),
      ),
    );
  return new Set(rows.map((row) => row.id));
}

export async function markMissionAnswersSeen(db: Writer, applicantId: string): Promise<void> {
  await db
    .update(missionApplications)
    .set({ seenAt: new Date() })
    .where(
      and(
        eq(missionApplications.applicantId, applicantId),
        // Pending ones too: their mission may be over.
        ne(missionApplications.status, "withdrawn"),
      ),
    );
}

/** The same rules as the two counts of the author, on what the board has loaded. */
export function waitsForAuthor(mission: Mission, applications: MissionApplication[]): boolean {
  if (mission.hidden || (mission.status !== "open" && mission.status !== "in_progress")) {
    return false;
  }
  const placeFree = mission.acceptedCount < mission.places;
  return applications.some(
    (one) =>
      (one.status === "pending" && placeFree) ||
      (one.status === "accepted" && one.deliverableUrl !== undefined && !one.validation),
  );
}
