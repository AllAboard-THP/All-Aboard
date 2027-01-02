/** Alerts about new missions, skill by skill (Docs/product/missions.md, slice 8). */
import { and, asc, countDistinct, eq, gt, inArray, isNull, ne, notExists, or, sql } from "drizzle-orm";
import type { Skill } from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import {
  missionApplications,
  missionInvitations,
  missions,
  missionSkillAlerts,
  missionSkills,
  skills,
  userBlocks,
  users,
} from "../db/schema.js";
import { takesApplications } from "./mission-state.js";

type Reader = Pick<AppDatabase, "select" | "selectDistinct">;
type Writer = Pick<AppDatabase, "select" | "insert" | "delete" | "update">;

/** Below this many members, the author reads nothing: it could give someone away. */
export const ALERT_REACH_MIN = 5;

/** Skills the member wants to hear about. Private to them. */
export async function loadMissionAlerts(db: Reader, memberId: string): Promise<Skill[]> {
  return db
    .select({ id: skills.id, slug: skills.slug, label: skills.label, active: skills.active })
    .from(missionSkillAlerts)
    .innerJoin(skills, eq(missionSkillAlerts.skillId, skills.id))
    .where(and(eq(missionSkillAlerts.userId, memberId), eq(skills.active, true)))
    .orderBy(asc(skills.label));
}

/** Doing it twice changes nothing. False when the skill does not exist. */
export async function setMissionAlert(
  db: Writer,
  memberId: string,
  skillId: string,
  on: boolean,
): Promise<boolean> {
  const [skill] = await db
    .select({ active: skills.active })
    .from(skills)
    .where(eq(skills.id, skillId))
    .limit(1);
  // An alert on a skill that was retired can still be turned off.
  if (!skill || (on && !skill.active)) return false;
  if (on) {
    await db.insert(missionSkillAlerts).values({ userId: memberId, skillId }).onConflictDoNothing();
  } else {
    await db
      .delete(missionSkillAlerts)
      .where(
        and(eq(missionSkillAlerts.userId, memberId), eq(missionSkillAlerts.skillId, skillId)),
      );
  }
  return true;
}

/**
 * Missions that match an alert, published after it was turned on and since the
 * member last opened the list, and that they can still apply to.
 */
export async function newMissionsFor(db: Reader, memberId: string): Promise<Set<string>> {
  const rows = await db
    .selectDistinct({ id: missions.id })
    .from(missionSkillAlerts)
    .innerJoin(users, eq(missionSkillAlerts.userId, users.id))
    .innerJoin(missionSkills, eq(missionSkills.skillId, missionSkillAlerts.skillId))
    .innerJoin(missions, eq(missionSkills.missionId, missions.id))
    .where(
      and(
        eq(missionSkillAlerts.userId, memberId),
        ne(missions.authorId, memberId),
        gt(missions.createdAt, missionSkillAlerts.createdAt),
        or(isNull(users.missionAlertsSeenAt), gt(missions.createdAt, users.missionAlertsSeenAt)),
        takesApplications(),
        notExists(
          db
            .select({ one: sql`1` })
            .from(missionApplications)
            .where(
              and(
                eq(missionApplications.missionId, missions.id),
                eq(missionApplications.applicantId, memberId),
              ),
            ),
        ),
        // Invited: that is what they are told about.
        notExists(
          db
            .select({ one: sql`1` })
            .from(missionInvitations)
            .where(
              and(
                eq(missionInvitations.missionId, missions.id),
                eq(missionInvitations.userId, memberId),
                ne(missionInvitations.status, "cancelled"),
              ),
            ),
        ),
        notExists(
          db
            .select({ one: sql`1` })
            .from(userBlocks)
            .where(
              or(
                and(
                  eq(userBlocks.blockerId, memberId),
                  eq(userBlocks.blockedId, missions.authorId),
                ),
                and(
                  eq(userBlocks.blockerId, missions.authorId),
                  eq(userBlocks.blockedId, memberId),
                ),
              ),
            ),
        ),
      ),
    );
  return new Set(rows.map((row) => row.id));
}

/** The member opened the list. The database's clock, like the dates it is compared to. */
export async function markMissionAlertsSeen(db: Writer, memberId: string): Promise<void> {
  await db
    .update(users)
    .set({ missionAlertsSeenAt: sql`now()` })
    .where(eq(users.id, memberId));
}

/** Members a mission with these skills would reach. Undefined below {@link ALERT_REACH_MIN}. */
export async function missionAlertReach(
  db: Reader,
  skillIds: string[],
  authorId: string,
): Promise<number | undefined> {
  if (skillIds.length === 0) return undefined;
  const [row] = await db
    .select({ members: countDistinct(missionSkillAlerts.userId) })
    .from(missionSkillAlerts)
    .where(
      and(inArray(missionSkillAlerts.skillId, skillIds), ne(missionSkillAlerts.userId, authorId)),
    );
  const members = row?.members ?? 0;
  return members >= ALERT_REACH_MIN ? members : undefined;
}

/** Who wants to hear about a mission with these skills, and for which of them. */
export async function membersToAlert(
  db: Reader,
  skillIds: string[],
  authorId: string,
): Promise<{ recipientId: string; skills: string[] }[]> {
  if (skillIds.length === 0) return [];
  const rows = await db
    .select({ memberId: missionSkillAlerts.userId, label: skills.label })
    .from(missionSkillAlerts)
    .innerJoin(skills, eq(missionSkillAlerts.skillId, skills.id))
    .where(
      and(inArray(missionSkillAlerts.skillId, skillIds), ne(missionSkillAlerts.userId, authorId)),
    )
    .orderBy(asc(skills.label));
  const labels = new Map<string, string[]>();
  for (const row of rows) labels.set(row.memberId, [...(labels.get(row.memberId) ?? []), row.label]);
  return [...labels].map(([recipientId, wanted]) => ({ recipientId, skills: wanted }));
}
