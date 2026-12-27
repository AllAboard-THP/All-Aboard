/**
 * Open spots of a project and the applications to them (Docs/product/projects.md,
 * slices 16 to 18). Expiry is computed on read: no job.
 */
import { and, asc, count, desc, eq, gt, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import type {
  MyProjectApplication,
  OwnedProjectSpot,
  ProjectOpenSpot,
  ProjectSpot,
  ProjectSpotApplication,
  Skill,
} from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import {
  projectApplications,
  projectContributors,
  projects,
  projectSpots,
  projectSpotSkills,
  skills,
  users,
} from "../db/schema.js";
import { rowToPerson } from "./missions-query.js";
import { PROJECT_CONTRIBUTORS_MAX, takenSeat } from "./project-team.js";

/** Spots a project can have open at once. */
export const PROJECT_SPOTS_MAX = 3;
/** Spots one owner can open in a rolling 24 hours, all projects together. */
export const PROJECT_SPOTS_PER_DAY = 10;
/** Days a spot shows before its owner opens it again. */
export const PROJECT_SPOT_DAYS = 30;
/** Applications one member can send in a rolling 24 hours. */
export const PROJECT_APPLICATIONS_PER_DAY = 10;
/** Days an application waits. After that the owner can no longer accept it. */
export const PROJECT_APPLICATION_DAYS = 30;
/** Days a closed spot stays on the team page, and an answer in "My applications". */
const HISTORY_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

type Reader = Pick<AppDatabase, "select">;
type Writer = Pick<AppDatabase, "select" | "update">;
export type ProjectSpotRow = typeof projectSpots.$inferSelect;
export type ProjectApplicationRow = typeof projectApplications.$inferSelect;

const since = (days: number) => sql`now() - make_interval(days => ${days})`;
const isRecent = (date: Date, days: number) => date.getTime() + days * DAY_MS > Date.now();

/** Open and recent. It counts for its owner, even while the team is full. */
const liveSpot = and(
  eq(projectSpots.status, "open"),
  sql`${projectSpots.openedAt} > ${since(PROJECT_SPOT_DAYS)}`,
)!;

/**
 * The one definition of a spot people can see: live, with a seat left on the
 * team. The project page, the state on cards and the hub filter all read it.
 */
const openSpot = and(
  liveSpot,
  sql`(
    select count(*) from ${projectContributors}
    where ${projectContributors.projectId} = ${projectSpots.projectId} and ${takenSeat}
  ) < ${PROJECT_CONTRIBUTORS_MAX}`,
)!;

/** An application waiting for an answer. */
const liveApplication = and(
  eq(projectApplications.status, "pending"),
  sql`${projectApplications.appliedAt} > ${since(PROJECT_APPLICATION_DAYS)}`,
)!;

export const isLiveSpot = (row: ProjectSpotRow) =>
  row.status === "open" && isRecent(row.openedAt, PROJECT_SPOT_DAYS);

export const isLiveApplication = (row: ProjectApplicationRow) =>
  row.status === "pending" && isRecent(row.appliedAt, PROJECT_APPLICATION_DAYS);

const person = {
  id: users.id,
  fullName: users.fullName,
  email: users.email,
  avatarUrl: users.avatarUrl,
};

export async function findSpot(
  db: Reader,
  projectId: string,
  spotId: string,
): Promise<ProjectSpotRow | null> {
  const [row] = await db
    .select()
    .from(projectSpots)
    .where(and(eq(projectSpots.id, spotId), eq(projectSpots.projectId, projectId)));
  return row ?? null;
}

export async function countLiveSpots(db: Reader, projectId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(projectSpots)
    .where(and(eq(projectSpots.projectId, projectId), liveSpot));
  return row?.value ?? 0;
}

/** Spots the owner opened in the last 24 hours, deleted projects included. */
export async function countRecentSpots(db: Reader, ownerId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(projectSpots)
    .innerJoin(projects, eq(projectSpots.projectId, projects.id))
    .where(
      and(
        eq(projects.ownerId, ownerId),
        gt(projectSpots.openedAt, new Date(Date.now() - DAY_MS)),
      ),
    );
  return row?.value ?? 0;
}

export async function countRecentApplications(db: Reader, applicantId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(projectApplications)
    .where(
      and(
        eq(projectApplications.applicantId, applicantId),
        gt(projectApplications.appliedAt, new Date(Date.now() - DAY_MS)),
      ),
    );
  return row?.value ?? 0;
}

/** Skills wanted, per spot. */
export async function loadSpotSkills(db: Reader, spotIds: string[]): Promise<Map<string, Skill[]>> {
  const bySpot = new Map<string, Skill[]>();
  if (spotIds.length === 0) return bySpot;
  const rows = await db
    .select({ spotId: projectSpotSkills.spotId, skill: skills })
    .from(projectSpotSkills)
    .innerJoin(skills, eq(projectSpotSkills.skillId, skills.id))
    .where(inArray(projectSpotSkills.spotId, spotIds))
    .orderBy(asc(skills.label));
  for (const { spotId, skill } of rows) {
    const list = bySpot.get(spotId) ?? [];
    list.push({ id: skill.id, slug: skill.slug, label: skill.label, active: skill.active });
    bySpot.set(spotId, list);
  }
  return bySpot;
}

const toSpot = (row: ProjectSpotRow, wanted: Map<string, Skill[]>) => ({
  id: row.id,
  title: row.title,
  description: row.description,
  skills: wanted.get(row.id) ?? [],
  openedAt: row.openedAt.toISOString(),
});

/** Projects with an open spot, wanting this skill if given, for a `where` on `projects.id`. */
export function projectIdsWithOpenSpot(db: Reader, skillId?: string) {
  return db
    .select({ id: projectSpots.projectId })
    .from(projectSpots)
    .where(
      and(
        openSpot,
        skillId ?
          inArray(
            projectSpots.id,
            db
              .select({ id: projectSpotSkills.spotId })
              .from(projectSpotSkills)
              .where(eq(projectSpotSkills.skillId, skillId)),
          )
        : undefined,
      ),
    );
}

/** The open spots of each project, in short: what its card says. */
export async function loadOpenSpotsByProject(
  db: Reader,
  projectIds: string[],
): Promise<Map<string, ProjectOpenSpot[]>> {
  const byProject = new Map<string, ProjectOpenSpot[]>();
  if (projectIds.length === 0) return byProject;
  const rows = await db
    .select({ id: projectSpots.id, title: projectSpots.title, projectId: projectSpots.projectId })
    .from(projectSpots)
    .where(and(inArray(projectSpots.projectId, projectIds), openSpot))
    .orderBy(asc(projectSpots.createdAt), asc(projectSpots.id));
  const wanted = await loadSpotSkills(
    db,
    rows.map((row) => row.id),
  );
  for (const { id, title, projectId } of rows) {
    const list = byProject.get(projectId) ?? [];
    list.push({ id, title, skills: wanted.get(id) ?? [] });
    byProject.set(projectId, list);
  }
  return byProject;
}

/** When the newest open spot of the project in the current row was created. Null: none. */
export const newestOpenSpotDate = sql`(
  select max(${projectSpots.createdAt}) from ${projectSpots}
  where ${projectSpots.projectId} = ${projects.id} and ${openSpot}
)`;

/** That spot, per project. Its creation counts, not its last opening: see slice 18. */
export async function loadNewestOpenSpots(
  db: Reader,
  projectIds: string[],
): Promise<Map<string, { title: string; createdAt: Date }>> {
  const rows = await db
    .select({
      projectId: projectSpots.projectId,
      title: projectSpots.title,
      createdAt: projectSpots.createdAt,
    })
    .from(projectSpots)
    .where(and(inArray(projectSpots.projectId, projectIds), openSpot))
    .orderBy(asc(projectSpots.createdAt), asc(projectSpots.id));
  // The last one of each project stays.
  return new Map(rows.map(({ projectId, ...spot }) => [projectId, spot]));
}

/** Public: the spots open now. None when the team is full. */
export async function loadOpenSpots(
  db: Reader,
  projectId: string,
  viewerId?: string,
): Promise<ProjectSpot[]> {
  const rows = await db
    .select()
    .from(projectSpots)
    .where(and(eq(projectSpots.projectId, projectId), openSpot))
    .orderBy(asc(projectSpots.createdAt), asc(projectSpots.id));
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const wanted = await loadSpotSkills(db, ids);
  const own =
    viewerId ?
      await db
        .select()
        .from(projectApplications)
        .where(
          and(
            eq(projectApplications.applicantId, viewerId),
            inArray(projectApplications.spotId, ids),
          ),
        )
    : [];
  return rows.map((row) => {
    const mine = own.find((one) => one.spotId === row.id);
    const state =
      mine?.status === "declined" ? ("declined" as const)
      : mine && isLiveApplication(mine) ? ("pending" as const)
      : null;
    return { ...toSpot(row, wanted), ...(state ? { viewerApplication: state } : {}) };
  });
}

/** For the owner: spots that can still be answered or opened again, with who applied. */
export async function loadOwnedSpots(db: Reader, projectId: string): Promise<OwnedProjectSpot[]> {
  const rows = await db
    .select()
    .from(projectSpots)
    .where(
      and(
        eq(projectSpots.projectId, projectId),
        or(
          eq(projectSpots.status, "open"),
          and(
            eq(projectSpots.status, "closed"),
            sql`${projectSpots.updatedAt} > ${since(HISTORY_DAYS)}`,
          ),
        ),
      ),
    )
    .orderBy(asc(projectSpots.createdAt), asc(projectSpots.id));
  const ids = rows.map((row) => row.id);
  const wanted = await loadSpotSkills(db, ids);
  const applications = new Map<string, ProjectSpotApplication[]>();
  if (ids.length > 0) {
    const waiting = await db
      .select({ application: projectApplications, person })
      .from(projectApplications)
      .innerJoin(users, eq(projectApplications.applicantId, users.id))
      .where(and(inArray(projectApplications.spotId, ids), liveApplication))
      .orderBy(asc(projectApplications.appliedAt), asc(projectApplications.id));
    for (const { application, person: applicant } of waiting) {
      const list = applications.get(application.spotId) ?? [];
      list.push({
        id: application.id,
        applicant: rowToPerson(applicant),
        message: application.message ?? "",
        appliedAt: application.appliedAt.toISOString(),
      });
      applications.set(application.spotId, list);
    }
  }
  return rows.map((row) => ({
    ...toSpot(row, wanted),
    state:
      row.status === "closed" ? "closed"
      : isLiveSpot(row) ? "open"
      : "expired",
    applications: applications.get(row.id) ?? [],
  }));
}

/** Answers the applicant can still read. */
const recentAnswer = and(
  inArray(projectApplications.status, ["accepted", "declined", "closed"]),
  sql`${projectApplications.answeredAt} > ${since(HISTORY_DAYS)}`,
)!;

/** The member's applications: those waiting or just expired, and the answers of 30 days. */
export async function loadMyApplications(
  db: Reader,
  userId: string,
): Promise<MyProjectApplication[]> {
  const rows = await db
    .select({
      application: projectApplications,
      spot: projectSpots,
      project: { id: projects.id, title: projects.title },
      owner: person,
    })
    .from(projectApplications)
    .innerJoin(projectSpots, eq(projectApplications.spotId, projectSpots.id))
    .innerJoin(projects, eq(projectSpots.projectId, projects.id))
    .innerJoin(users, eq(projects.ownerId, users.id))
    .where(
      and(
        eq(projectApplications.applicantId, userId),
        isNull(projects.deletedAt),
        or(
          recentAnswer,
          and(
            eq(projectApplications.status, "pending"),
            sql`${projectApplications.appliedAt} > ${since(PROJECT_APPLICATION_DAYS + HISTORY_DAYS)}`,
          ),
        ),
      ),
    )
    .orderBy(desc(projectApplications.appliedAt), asc(projectApplications.id));
  return rows.map(({ application, spot, project, owner }) => ({
    id: application.id,
    project,
    owner: rowToPerson(owner),
    spot: { id: spot.id, title: spot.title },
    state:
      application.status === "accepted" || application.status === "declined" ? application.status
      : application.status === "closed" ?
        spot.status === "filled" ? "filled"
        : "closed"
      : isLiveApplication(application) ? "pending"
      : "expired",
    ...(application.message ? { message: application.message } : {}),
    appliedAt: application.appliedAt.toISOString(),
    ...(application.answeredAt ? { answeredAt: application.answeredAt.toISOString() } : {}),
    unseen: application.status !== "pending" && application.seenAt === null,
  }));
}

/** Applications waiting for the owner, all their projects together. */
export async function countWaitingApplications(db: Reader, ownerId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(projectApplications)
    .innerJoin(projectSpots, eq(projectApplications.spotId, projectSpots.id))
    .innerJoin(projects, eq(projectSpots.projectId, projects.id))
    .where(and(eq(projects.ownerId, ownerId), isNull(projects.deletedAt), liveApplication));
  return row?.value ?? 0;
}

/** Answers the applicant has not seen yet. */
export async function countUnseenAnswers(db: Reader, userId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(projectApplications)
    .innerJoin(projectSpots, eq(projectApplications.spotId, projectSpots.id))
    .innerJoin(projects, eq(projectSpots.projectId, projects.id))
    .where(
      and(
        eq(projectApplications.applicantId, userId),
        isNull(projectApplications.seenAt),
        isNull(projects.deletedAt),
        recentAnswer,
      ),
    );
  return row?.value ?? 0;
}

/** What each member wrote to join the team, per member. */
export async function loadJoinMessages(
  db: Reader,
  projectId: string,
): Promise<Map<string, { spotTitle: string; message: string }>> {
  const rows = await db
    .select({
      userId: projectApplications.applicantId,
      spotTitle: projectSpots.title,
      message: projectApplications.message,
    })
    .from(projectApplications)
    .innerJoin(projectSpots, eq(projectApplications.spotId, projectSpots.id))
    .where(
      and(
        eq(projectSpots.projectId, projectId),
        eq(projectApplications.status, "accepted"),
        isNotNull(projectApplications.message),
      ),
    )
    .orderBy(asc(projectApplications.answeredAt));
  return new Map(
    rows.map((row) => [row.userId, { spotTitle: row.spotTitle, message: row.message! }]),
  );
}

/** The spot is filled or closed: whoever still waits reads it in "My applications". */
export async function closeSpotApplications(tx: Writer, spotId: string): Promise<void> {
  await tx
    .update(projectApplications)
    .set({ status: "closed", message: null, answeredAt: new Date(), seenAt: null })
    .where(and(eq(projectApplications.spotId, spotId), eq(projectApplications.status, "pending")));
}

/** Nothing is left to answer, and nobody to read what they wrote. */
export async function closeProjectApplications(tx: Writer, projectId: string): Promise<void> {
  const spots = spotsOf(tx, projectId);
  await tx
    .update(projectApplications)
    .set({ status: "closed", message: null, answeredAt: new Date() })
    .where(
      and(inArray(projectApplications.spotId, spots), eq(projectApplications.status, "pending")),
    );
  await tx
    .update(projectApplications)
    .set({ message: null })
    .where(and(inArray(projectApplications.spotId, spots), isNotNull(projectApplications.message)));
}

/** The member is on the team now: they wait for nothing else on this project. */
export async function withdrawMemberApplications(
  tx: Writer,
  projectId: string,
  userId: string,
): Promise<void> {
  await tx
    .update(projectApplications)
    .set({ status: "withdrawn", message: null })
    .where(
      and(
        eq(projectApplications.applicantId, userId),
        eq(projectApplications.status, "pending"),
        inArray(projectApplications.spotId, spotsOf(tx, projectId)),
      ),
    );
}

/** A block withdraws the applications between the two members, whoever owns the project. */
export async function withdrawApplicationsBetween(
  tx: Writer,
  firstId: string,
  secondId: string,
): Promise<void> {
  const spotsOwnedBy = (ownerId: string) =>
    tx
      .select({ id: projectSpots.id })
      .from(projectSpots)
      .innerJoin(projects, eq(projectSpots.projectId, projects.id))
      .where(eq(projects.ownerId, ownerId));
  await tx
    .update(projectApplications)
    .set({ status: "withdrawn", message: null })
    .where(
      and(
        eq(projectApplications.status, "pending"),
        or(
          and(
            eq(projectApplications.applicantId, secondId),
            inArray(projectApplications.spotId, spotsOwnedBy(firstId)),
          ),
          and(
            eq(projectApplications.applicantId, firstId),
            inArray(projectApplications.spotId, spotsOwnedBy(secondId)),
          ),
        ),
      ),
    );
}

export async function markAnswersSeen(db: Writer, userId: string): Promise<void> {
  await db
    .update(projectApplications)
    .set({ seenAt: new Date() })
    .where(
      and(
        eq(projectApplications.applicantId, userId),
        ne(projectApplications.status, "pending"),
        isNull(projectApplications.seenAt),
      ),
    );
}

function spotsOf(db: Reader, projectId: string) {
  return db
    .select({ id: projectSpots.id })
    .from(projectSpots)
    .where(eq(projectSpots.projectId, projectId));
}
