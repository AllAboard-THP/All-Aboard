/**
 * Inviting people who already took part in one of the author's missions
 * (Docs/product/missions.md, slice 11). Accepting makes them a participant:
 * the author has already chosen them. Private to the author, the invited person
 * and admins.
 */
import {
  and,
  count,
  desc,
  eq,
  exists,
  gt,
  inArray,
  isNull,
  ne,
  not,
  notExists,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type {
  MissionInvitation,
  MissionInvitationBlocker,
  MissionInvitationCandidate,
} from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import {
  experienceCertifications,
  missionApplications,
  missionInvitations,
  missions,
  userBlocks,
  users,
} from "../db/schema.js";
import { endedMission, liveMission, missionHasEnded, placeFree } from "./mission-state.js";
import { rowToPerson, type MissionRow } from "./missions-query.js";
import { Refusal } from "./project-change.js";

type Reader = Pick<AppDatabase, "select">;
type Writer = Pick<AppDatabase, "select" | "insert" | "update">;

/** Invitations one author can send in a rolling 24 hours. */
export const MISSION_INVITATIONS_PER_DAY = 20;
/** People offered at once, latest first. */
const CANDIDATES_MAX = 50;

const personColumns = {
  id: users.id,
  fullName: users.fullName,
  email: users.email,
  avatarUrl: users.avatarUrl,
};

/**
 * Someone can still join: the author could accept them too. The start and the
 * deadline do not stop it, which helps to replace someone who left.
 */
export function joinableMission(): SQL {
  return and(liveMission(), isNull(missions.hiddenAt), not(endedMission()), placeFree())!;
}

/** Same rule as {@link joinableMission}, with the reason. */
export function joinBlocker(
  mission: Pick<MissionRow, "status" | "endsAt" | "places" | "hiddenAt">,
  acceptedCount: number,
): MissionInvitationBlocker | null {
  if (mission.hiddenAt) return "mission_hidden";
  if (mission.status === "completed" || mission.status === "cancelled") return "mission_closed";
  if (missionHasEnded(mission.endsAt)) return "mission_ended";
  if (acceptedCount >= mission.places) return "mission_full";
  return null;
}

async function countAccepted(db: Reader, missionId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(missionApplications)
    .where(
      and(eq(missionApplications.missionId, missionId), eq(missionApplications.status, "accepted")),
    );
  return row?.value ?? 0;
}

export async function missionJoinBlocker(
  db: Reader,
  mission: MissionRow,
): Promise<MissionInvitationBlocker | null> {
  return joinBlocker(mission, await countAccepted(db, mission.id));
}

/** Invitations of a mission, latest first. A cancelled one never happened. */
export async function loadInvitations(db: Reader, missionId: string): Promise<MissionInvitation[]> {
  const rows = await db
    .select({ invitation: missionInvitations, person: personColumns })
    .from(missionInvitations)
    .innerJoin(users, eq(missionInvitations.userId, users.id))
    .where(
      and(eq(missionInvitations.missionId, missionId), ne(missionInvitations.status, "cancelled")),
    )
    .orderBy(desc(missionInvitations.invitedAt));
  return rows.map(({ invitation, person }) => ({
    person: rowToPerson(person),
    status: invitation.status as MissionInvitation["status"],
    invitedAt: invitation.invitedAt.toISOString(),
    ...(invitation.answeredAt ? { answeredAt: invitation.answeredAt.toISOString() } : {}),
  }));
}

/** Either one blocked the other. */
function blockBetween(db: Reader, firstId: string): SQL {
  return exists(
    db
      .select({ one: sql`1` })
      .from(userBlocks)
      .where(
        or(
          and(
            eq(userBlocks.blockerId, firstId),
            eq(userBlocks.blockedId, missionApplications.applicantId),
          ),
          and(
            eq(userBlocks.blockerId, missionApplications.applicantId),
            eq(userBlocks.blockedId, firstId),
          ),
        ),
      ),
  );
}

/** Took part in another mission of this author, and did not leave it. */
const participantOf = (authorId: string, exceptMissionId: string) =>
  and(
    eq(missions.authorId, authorId),
    ne(missions.id, exceptMissionId),
    // Its title would show.
    isNull(missions.hiddenAt),
    eq(missionApplications.status, "accepted"),
  );

export async function wasParticipant(
  db: Reader,
  authorId: string,
  memberId: string,
  exceptMissionId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: missionApplications.id })
    .from(missionApplications)
    .innerJoin(missions, eq(missionApplications.missionId, missions.id))
    .where(
      and(participantOf(authorId, exceptMissionId), eq(missionApplications.applicantId, memberId)),
    )
    .limit(1);
  return row !== undefined;
}

/** People the author can invite to this mission, latest participation first. Facts, no ranking. */
export async function loadInvitationCandidates(
  db: Pick<AppDatabase, "select" | "selectDistinctOn">,
  mission: Pick<MissionRow, "id" | "authorId">,
): Promise<MissionInvitationCandidate[]> {
  const here = alias(missionApplications, "here");
  const joinedAt = sql`coalesce(${missionApplications.decidedAt}, ${missionApplications.createdAt})`;
  /** One application per person: their latest participation. */
  const latest = db
    .selectDistinctOn([missionApplications.applicantId], { id: missionApplications.id })
    .from(missionApplications)
    .innerJoin(missions, eq(missionApplications.missionId, missions.id))
    .where(
      and(
        participantOf(mission.authorId, mission.id),
        not(blockBetween(db, mission.authorId)),
        // Already on this mission, or waiting for an answer to their application.
        notExists(
          db
            .select({ one: sql`1` })
            .from(here)
            .where(
              and(
                eq(here.missionId, mission.id),
                eq(here.applicantId, missionApplications.applicantId),
                inArray(here.status, ["pending", "accepted"]),
              ),
            ),
        ),
        // Invited and waiting, or they said no.
        notExists(
          db
            .select({ one: sql`1` })
            .from(missionInvitations)
            .where(
              and(
                eq(missionInvitations.missionId, mission.id),
                eq(missionInvitations.userId, missionApplications.applicantId),
                inArray(missionInvitations.status, ["pending", "declined"]),
              ),
            ),
        ),
      ),
    )
    .orderBy(missionApplications.applicantId, desc(joinedAt))
    .as("latest");
  const rows = await db
    .select({
      person: personColumns,
      missionId: missions.id,
      title: missions.title,
      validatedAt: experienceCertifications.createdAt,
    })
    .from(latest)
    .innerJoin(missionApplications, eq(missionApplications.id, latest.id))
    .innerJoin(missions, eq(missionApplications.missionId, missions.id))
    .innerJoin(users, eq(missionApplications.applicantId, users.id))
    .leftJoin(
      experienceCertifications,
      and(
        eq(experienceCertifications.applicationId, missionApplications.id),
        isNull(experienceCertifications.revokedAt),
      ),
    )
    .orderBy(desc(joinedAt))
    .limit(CANDIDATES_MAX);
  return rows.map((row) => ({
    person: rowToPerson(row.person),
    mission: { id: row.missionId, title: row.title },
    validated: row.validatedAt !== null,
  }));
}

/** Sends an invitation. Throws a {@link Refusal} when it cannot be. */
export async function inviteToMission(
  db: AppDatabase,
  mission: MissionRow,
  memberId: string,
): Promise<void> {
  const [recent] = await db
    .select({ value: count() })
    .from(missionInvitations)
    .innerJoin(missions, eq(missionInvitations.missionId, missions.id))
    .where(
      and(
        eq(missions.authorId, mission.authorId),
        gt(missionInvitations.invitedAt, sql`now() - interval '24 hours'`),
      ),
    );
  if ((recent?.value ?? 0) >= MISSION_INVITATIONS_PER_DAY) throw new Refusal(429, "rate_limited");

  await db.transaction(async (tx) => {
    const [application] = await tx
      .select({ status: missionApplications.status })
      .from(missionApplications)
      .where(
        and(
          eq(missionApplications.missionId, mission.id),
          eq(missionApplications.applicantId, memberId),
        ),
      )
      .limit(1);
    if (application?.status === "pending" || application?.status === "accepted") {
      throw new Refusal(409, "person_already_applied");
    }
    const [sent] = await tx
      .insert(missionInvitations)
      .values({ missionId: mission.id, userId: memberId })
      .onConflictDoUpdate({
        target: [missionInvitations.missionId, missionInvitations.userId],
        set: { status: "pending", invitedAt: sql`now()`, answeredAt: null },
        // Cancelled, or they joined and left since. Never someone who said no.
        setWhere: inArray(missionInvitations.status, ["cancelled", "accepted"]),
      })
      .returning({ id: missionInvitations.id });
    if (sent) return;
    const [existing] = await tx
      .select({ status: missionInvitations.status })
      .from(missionInvitations)
      .where(
        and(eq(missionInvitations.missionId, mission.id), eq(missionInvitations.userId, memberId)),
      )
      .limit(1);
    throw new Refusal(
      409,
      existing?.status === "declined" ? "mission_invitation_declined" : "already_invited",
    );
  });
}

/** The author takes a pending invitation back. False when there is none. */
export async function cancelMissionInvitation(
  db: Writer,
  missionId: string,
  memberId: string,
): Promise<boolean> {
  return answerPending(db, missionId, memberId, "cancelled");
}

/** False when no invitation waits. */
async function answerPending(
  db: Writer,
  missionId: string,
  memberId: string,
  status: "accepted" | "declined" | "cancelled",
): Promise<boolean> {
  const rows = await db
    .update(missionInvitations)
    .set({ status, answeredAt: sql`now()` })
    .where(
      and(
        eq(missionInvitations.missionId, missionId),
        eq(missionInvitations.userId, memberId),
        eq(missionInvitations.status, "pending"),
      ),
    )
    .returning({ id: missionInvitations.id });
  return rows.length > 0;
}

export async function declineMissionInvitation(
  db: Writer,
  missionId: string,
  memberId: string,
): Promise<void> {
  if (!(await answerPending(db, missionId, memberId, "declined"))) {
    throw new Refusal(409, "invitation_not_pending");
  }
}

/** Makes the invited person a participant, at once. Throws a {@link Refusal} when it is too late. */
export async function joinMissionByInvitation(
  db: AppDatabase,
  missionId: string,
  memberId: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    // The lock that accepting takes: the last place goes to one person.
    const [mission] = await tx.select().from(missions).where(eq(missions.id, missionId)).for("update");
    if (!mission) throw new Refusal(404, "mission_not_found");
    if (!(await answerPending(tx, missionId, memberId, "accepted"))) {
      throw new Refusal(409, "invitation_not_pending");
    }
    const blocker = joinBlocker(mission, await countAccepted(tx, missionId));
    if (blocker) throw new Refusal(409, blocker);
    const now = sql`now()`;
    // Seen: they did it themself, it is no news to them.
    const joined = {
      status: "accepted" as const,
      message: "",
      decidedAt: now,
      seenAt: now,
      leftAt: null,
      appliedAt: now,
      firstAnsweredAt: null,
      joinedByInvitation: true,
      updatedAt: now,
    };
    await tx
      .insert(missionApplications)
      .values({ missionId, applicantId: memberId, ...joined })
      .onConflictDoUpdate({
        target: [missionApplications.missionId, missionApplications.applicantId],
        set: joined,
      });
  });
}

/** Invitations the member can still accept, latest first. */
export async function openInvitationsOf(
  db: Reader,
  memberId: string,
): Promise<{ missionId: string; invitedAt: Date }[]> {
  return db
    .select({ missionId: missionInvitations.missionId, invitedAt: missionInvitations.invitedAt })
    .from(missionInvitations)
    .innerJoin(missions, eq(missionInvitations.missionId, missions.id))
    .where(
      and(
        eq(missionInvitations.userId, memberId),
        eq(missionInvitations.status, "pending"),
        joinableMission(),
      ),
    )
    .orderBy(desc(missionInvitations.invitedAt));
}

export async function hasPendingInvitation(
  db: Reader,
  missionId: string,
  memberId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: missionInvitations.id })
    .from(missionInvitations)
    .where(
      and(
        eq(missionInvitations.missionId, missionId),
        eq(missionInvitations.userId, memberId),
        eq(missionInvitations.status, "pending"),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/** A block cancels the invitations waiting between the two members, whoever is the author. */
export async function cancelMissionInvitationsBetween(
  tx: Writer,
  firstId: string,
  secondId: string,
): Promise<void> {
  const missionsBy = (authorId: string) =>
    tx.select({ id: missions.id }).from(missions).where(eq(missions.authorId, authorId));
  await tx
    .update(missionInvitations)
    .set({ status: "cancelled", answeredAt: sql`now()` })
    .where(
      and(
        eq(missionInvitations.status, "pending"),
        or(
          and(
            eq(missionInvitations.userId, secondId),
            inArray(missionInvitations.missionId, missionsBy(firstId)),
          ),
          and(
            eq(missionInvitations.userId, firstId),
            inArray(missionInvitations.missionId, missionsBy(secondId)),
          ),
        ),
      ),
    );
}
