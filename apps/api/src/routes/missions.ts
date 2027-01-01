/**
 * Missions (#193, ADR 0010): mentors and admins post, anyone applies, the author accepts
 * and validates each participant. A validation is an experience certification,
 * published on Intuition through the `experience.attested` outbox event.
 */
import type { FastifyInstance, FastifyReply } from "fastify";
import {
  and,
  count,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  ne,
  not,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type {
  DeclinePendingResponse,
  MissionApplicationResponse,
  MissionResponse,
  MissionsResponse,
  MissionStatus,
  MyMissionApplicationsResponse,
  MyMissionsResponse,
  UserExperiencesResponse,
  UserMissionsResponse,
} from "@allaboard/types";
import type { EvaluateModerationFn } from "../agent/moderation.js";
import { isUuid } from "../auth/passkey/config.js";
import { verifySession } from "../auth/session.js";
import type { AppDatabase } from "../db/client.js";
import {
  experienceCertifications,
  missionApplications,
  missions,
  missionSkills,
  outboxEvents,
  skills,
  users,
} from "../db/schema.js";
import {
  canPostMissions,
  getJwtUser,
  resolveAuthenticatedUser,
  type AuthenticatedUser,
} from "../lib/auth-helpers.js";
import {
  activeValidation as withActiveValidation,
  concernedByClosing,
  markMissionAnswersSeen,
  unseenMissionAnswers,
  waitsForAuthor,
} from "../lib/mission-counts.js";
import { newMissionsFor } from "../lib/mission-alerts.js";
import { hasPendingInvitation, missionJoinBlocker } from "../lib/mission-invitations.js";
import { loadMissionProofs } from "../lib/mission-proofs.js";
import { loadAnswerTimes, loadAuthorRecord } from "../lib/mission-record.js";
import {
  deadlineHasPassed,
  endedMission,
  isLaterDay,
  liveMission,
  missionHasEnded,
} from "../lib/mission-state.js";
import {
  loadApplications,
  loadMission,
  loadMissions,
  loadUserExperiences,
  type ExperienceCertificationRow,
  type MissionApplicationRow,
  type MissionRow,
} from "../lib/missions-query.js";
import {
  createMissionApplicationBodySchema,
  createMissionBodySchema,
  missionApplicationDecisionBodySchema,
  updateMissionApplicationBodySchema,
  updateMissionBodySchema,
  validateMissionApplicationBodySchema,
} from "../lib/schemas.js";
import { canSendWith, loadBlockState } from "../services/chat-safety.js";
import {
  announceMission,
  notifyMission,
  notifyMissionMembers,
} from "../services/mission-push.js";
import {
  contentShouldBeFlagged,
  moderationContentFromFields,
} from "../services/profanity.js";
import { loadUserById } from "../services/user-profile.js";

export const EXPERIENCE_ATTESTED = "experience.attested";

/** Missions one author can create in a rolling 24 hours. */
export const MISSIONS_PER_DAY = 10;

/** Validations one author can give in a rolling 24 hours (ADR 0010, risks). */
export const VALIDATIONS_PER_DAY = 50;

/** Missions shown on the profile of their author (slice 10). */
const PROFILE_MISSIONS = 5;

const DAY_MS = 24 * 60 * 60 * 1000;

const CLOSED_STATUSES: MissionStatus[] = ["completed", "cancelled"];

class ConflictError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

function isUniqueViolation(error: unknown): boolean {
  const code =
    (error as { code?: string }).code ??
    (error as { cause?: { code?: string } }).cause?.code;
  return code === "23505";
}

async function resolveViewer(
  db: AppDatabase,
  request: { user: unknown },
): Promise<AuthenticatedUser | null> {
  const jwtUser = getJwtUser(request);
  return resolveAuthenticatedUser(db, jwtUser.sub, jwtUser.role);
}

async function findMission(db: AppDatabase, id: string): Promise<MissionRow | null> {
  if (!isUuid(id)) return null;
  const [row] = await db.select().from(missions).where(eq(missions.id, id)).limit(1);
  return row ?? null;
}

/** A hidden mission is unknown to everyone but its author and admins. */
function canSee(mission: MissionRow, viewer: AuthenticatedUser | null): boolean {
  if (!mission.hiddenAt) return true;
  return viewer !== null && (viewer.id === mission.authorId || viewer.role === "admin");
}

async function findApplication(
  db: AppDatabase,
  missionId: string,
  applicationId: string,
): Promise<MissionApplicationRow | null> {
  if (!isUuid(applicationId)) return null;
  const [row] = await db
    .select()
    .from(missionApplications)
    .where(
      and(
        eq(missionApplications.id, applicationId),
        eq(missionApplications.missionId, missionId),
      ),
    )
    .limit(1);
  return row ?? null;
}

async function activeValidation(
  db: Pick<AppDatabase, "select">,
  applicationId: string,
): Promise<ExperienceCertificationRow | null> {
  const [row] = await db
    .select()
    .from(experienceCertifications)
    .where(
      and(
        eq(experienceCertifications.applicationId, applicationId),
        isNull(experienceCertifications.revokedAt),
      ),
    )
    .limit(1);
  return row ?? null;
}

async function acceptedCount(db: AppDatabase, missionId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(missionApplications)
    .where(
      and(
        eq(missionApplications.missionId, missionId),
        eq(missionApplications.status, "accepted"),
      ),
    );
  return row?.value ?? 0;
}

/** Members to tell when a mission is completed or cancelled (slice 7). */
async function membersToTellOfClosing(
  db: AppDatabase,
  missionId: string,
): Promise<{ recipientId: string }[]> {
  return db
    .select({ recipientId: missionApplications.applicantId })
    .from(missionApplications)
    .leftJoin(experienceCertifications, withActiveValidation)
    .where(and(eq(missionApplications.missionId, missionId), concernedByClosing));
}

/** Unknown or inactive skill ids are refused rather than silently dropped. */
async function checkSkillIds(db: AppDatabase, ids: string[]): Promise<boolean> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return true;
  const rows = await db
    .select({ id: skills.id })
    .from(skills)
    .where(and(inArray(skills.id, unique), eq(skills.active, true)));
  return rows.length === unique.length;
}

function toDate(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) return undefined;
  return value === null ? null : new Date(value);
}

function emptyToNull(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/** The first answer keeps its date when the author changes their mind (slice 10). */
const firstAnswer = () => sql`coalesce(${missionApplications.firstAnsweredAt}, now())`;

type PracticalDetails = Pick<MissionRow, "workMode" | "city" | "workload" | "applyBy">;

/**
 * Practical details once `body` is applied to `current` (slice 9), or why not.
 * A city only makes sense with a place to go to.
 */
function practicalDetails(
  body: {
    workMode?: PracticalDetails["workMode"];
    city?: string | null;
    workload?: string | null;
    applyBy?: string | null;
  },
  current: PracticalDetails,
  endsAt: Date | null,
): { values: PracticalDetails } | { refusal: "city_required" | "deadline_after_end" } {
  const workMode = body.workMode ?? current.workMode;
  const onPlace = workMode === "on_site" || workMode === "hybrid";
  const city = onPlace ? (emptyToNull(body.city) ?? (body.city === undefined ? current.city : null)) : null;
  if (onPlace && !city) return { refusal: "city_required" };
  const applyBy = body.applyBy === undefined ? current.applyBy : (toDate(body.applyBy) ?? null);
  if (applyBy && endsAt && isLaterDay(applyBy, endsAt)) return { refusal: "deadline_after_end" };
  const workload = body.workload === undefined ? current.workload : (emptyToNull(body.workload) ?? null);
  return { values: { workMode, city, workload, applyBy } };
}

const NO_DETAILS: PracticalDetails = { workMode: null, city: null, workload: null, applyBy: null };

export function registerMissionRoutes(
  app: FastifyInstance,
  db: AppDatabase | null,
  evaluateModeration: EvaluateModerationFn,
) {
  async function flagged(fields: Array<string | null | undefined>): Promise<boolean> {
    const content = moderationContentFromFields(fields);
    return content.length > 0 && contentShouldBeFlagged(db!, content, evaluateModeration);
  }

  /** Common prelude: database, signed-in viewer. */
  async function viewerOrReply(
    request: { user: unknown },
    reply: FastifyReply,
  ): Promise<AuthenticatedUser | null> {
    if (!db) {
      void reply.code(503).send({ error: "database_unavailable" });
      return null;
    }
    const viewer = await resolveViewer(db, request);
    if (!viewer) {
      void reply.code(401).send({ error: "unauthorized" });
      return null;
    }
    return viewer;
  }

  app.get(
    "/missions",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<MissionsResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const query = request.query as Record<string, unknown>;

      const conditions: SQL[] = [isNull(missions.hiddenAt)];
      if (
        query.kind === "personal_project" ||
        query.kind === "freelance" ||
        query.kind === "hackathon"
      ) {
        conditions.push(eq(missions.kind, query.kind));
      }
      // Default: what can still be joined or is running.
      if (query.status === "all") {
        conditions.push(ne(missions.status, "cancelled"));
      } else if (query.status === "completed") {
        // Over in fact, even when the author did not close it.
        conditions.push(or(eq(missions.status, "completed"), and(liveMission(), endedMission()))!);
      } else if (query.status === "open" || query.status === "in_progress") {
        conditions.push(eq(missions.status, query.status));
      } else {
        conditions.push(liveMission(), not(endedMission()));
      }
      // Slice 9. Hybrid work needs a place to go to: it is not remote.
      if (query.where === "remote") conditions.push(eq(missions.workMode, "remote"));
      if (typeof query.skill === "string" && query.skill.trim()) {
        const skill = query.skill.trim();
        const [skillRow] = await db!
          .select({ id: skills.id })
          .from(skills)
          .where(isUuid(skill) ? eq(skills.id, skill) : eq(skills.slug, skill.toLowerCase()))
          .limit(1);
        if (!skillRow) return { items: [] };
        const withSkill = db!
          .select({ id: missionSkills.missionId })
          .from(missionSkills)
          .where(eq(missionSkills.skillId, skillRow.id));
        conditions.push(inArray(missions.id, withSkill));
      }

      const [items, fresh] = await Promise.all([
        loadMissions(db!, { where: and(...conditions), viewerId: viewer.id }),
        newMissionsFor(db!, viewer.id),
      ]);
      return {
        items: items.map((item) => (fresh.has(item.id) ? { ...item, isNew: true as const } : item)),
      };
    },
  );

  // Public (slice 3): `/m/<id>` on Intuition must resolve for anyone. A valid
  // session adds the viewer's own application.
  app.get(
    "/missions/:id",
    async (request, reply): Promise<MissionResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const viewer = (await verifySession(request, db)) ? await resolveViewer(db, request) : null;
      const { id } = request.params as { id: string };
      const mission = await findMission(db, id);
      const found =
        mission && canSee(mission, viewer) ? await loadMission(db, id, viewer?.id) : null;
      if (!found) {
        return reply.code(404).send({ error: "mission_not_found" });
      }
      // Slice 10: who posts it, for visitors too.
      const [authorRecord, [person]] = await Promise.all([
        loadAuthorRecord(db, found.author.id),
        db.select({ headline: users.headline }).from(users).where(eq(users.id, found.author.id)),
      ]);
      const headline = person?.headline?.trim();
      const item = {
        ...found,
        author: { ...found.author, ...(headline ? { headline } : {}) },
        authorRecord,
      };
      // Slice 11: only the invited person reads it.
      if (viewer && (await hasPendingInvitation(db, found.id, viewer.id))) {
        const blocker = await missionJoinBlocker(db, mission!);
        // Over: the page says so, there is nothing left to answer.
        if (!blocker || blocker === "mission_full") {
          return { item: { ...item, viewerInvitation: { canJoin: !blocker } } };
        }
      }
      // Slice 4: before applying, a member reads what the author will see.
      const applied = item.viewerApplication && item.viewerApplication.status !== "withdrawn";
      if (viewer && viewer.id !== item.author.id && item.applicationsOpen && !applied) {
        const [viewerProofs] = await loadMissionProofs(db, [
          { missionId: item.id, memberId: viewer.id, skills: item.skills },
        ]);
        return { item: { ...item, viewerProofs: viewerProofs! } };
      }
      return { item };
    },
  );

  app.post(
    "/missions",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<MissionResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      if (!canPostMissions(viewer.role)) {
        return reply.code(403).send({ error: "mentor_only" });
      }
      const parsed = createMissionBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      const body = parsed.data;
      const details = practicalDetails(body, NO_DETAILS, toDate(body.endsAt) ?? null);
      if ("refusal" in details) {
        return reply.code(400).send({ error: details.refusal });
      }
      const skillIds = [...new Set(body.skillIds ?? [])];
      if (!(await checkSkillIds(db!, skillIds))) {
        return reply.code(404).send({ error: "skill_not_found" });
      }

      const [recent] = await db!
        .select({ value: count() })
        .from(missions)
        .where(
          and(
            eq(missions.authorId, viewer.id),
            gt(missions.createdAt, new Date(Date.now() - DAY_MS)),
          ),
        );
      if ((recent?.value ?? 0) >= MISSIONS_PER_DAY) {
        return reply.code(429).send({ error: "rate_limited" });
      }

      if (
        await flagged([
          body.title,
          body.description,
          body.compensation,
          body.city,
          body.workload,
        ])
      ) {
        return reply.code(422).send({ error: "content_rejected" });
      }

      const missionId = await db!.transaction(async (tx) => {
        const [row] = await tx
          .insert(missions)
          .values({
            authorId: viewer.id,
            kind: body.kind,
            title: body.title,
            description: body.description,
            githubRepoUrl: emptyToNull(body.githubRepoUrl) ?? null,
            compensation: emptyToNull(body.compensation) ?? null,
            places: body.places ?? 1,
            startsAt: toDate(body.startsAt) ?? null,
            endsAt: toDate(body.endsAt) ?? null,
            ...details.values,
          })
          .returning({ id: missions.id });
        if (skillIds.length > 0) {
          await tx
            .insert(missionSkills)
            .values(skillIds.map((skillId) => ({ missionId: row!.id, skillId })));
        }
        return row!.id;
      });

      // Slice 8: after the reply. Never throws.
      void announceMission(
        db!,
        { id: missionId, title: body.title, hiddenAt: null, authorId: viewer.id },
        skillIds,
      );
      void reply.code(201);
      return { item: (await loadMission(db!, missionId, viewer.id))! };
    },
  );

  app.patch(
    "/missions/:id",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<MissionResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id } = request.params as { id: string };
      const mission = await findMission(db!, id);
      if (!mission) {
        return reply.code(404).send({ error: "mission_not_found" });
      }
      if (mission.authorId !== viewer.id) {
        return reply.code(403).send({ error: "forbidden" });
      }
      const parsed = updateMissionBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      const body = parsed.data;

      if (CLOSED_STATUSES.includes(mission.status)) {
        return reply.code(409).send({ error: "mission_closed" });
      }
      const startsAt = body.startsAt === undefined ? mission.startsAt : toDate(body.startsAt);
      const endsAt = body.endsAt === undefined ? mission.endsAt : toDate(body.endsAt);
      if (startsAt && endsAt && endsAt < startsAt) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      const details = practicalDetails(body, mission, endsAt ?? null);
      if ("refusal" in details) {
        return reply.code(400).send({ error: details.refusal });
      }
      if (body.places !== undefined && body.places < (await acceptedCount(db!, mission.id))) {
        return reply.code(409).send({ error: "places_below_accepted" });
      }
      const skillIds = body.skillIds ? [...new Set(body.skillIds)] : undefined;
      if (skillIds && !(await checkSkillIds(db!, skillIds))) {
        return reply.code(404).send({ error: "skill_not_found" });
      }
      if (
        await flagged([
          body.title,
          body.description,
          body.compensation,
          body.city,
          body.workload,
        ])
      ) {
        return reply.code(422).send({ error: "content_rejected" });
      }

      const closing =
        body.status === "completed" || body.status === "cancelled" ? body.status : null;
      const saved = await db!.transaction(async (tx) => {
        const [row] = await tx
          .update(missions)
          .set({
            ...(body.kind ? { kind: body.kind } : {}),
            ...(body.title ? { title: body.title } : {}),
            ...(body.description ? { description: body.description } : {}),
            ...(body.githubRepoUrl !== undefined
              ? { githubRepoUrl: emptyToNull(body.githubRepoUrl) ?? null }
              : {}),
            ...(body.compensation !== undefined
              ? { compensation: emptyToNull(body.compensation) ?? null }
              : {}),
            ...(body.places !== undefined ? { places: body.places } : {}),
            ...(body.startsAt !== undefined ? { startsAt: startsAt ?? null } : {}),
            ...(body.endsAt !== undefined ? { endsAt: endsAt ?? null } : {}),
            ...details.values,
            ...(body.status ? { status: body.status } : {}),
            ...(closing ? { closedAt: new Date() } : {}),
            updatedAt: new Date(),
          })
          // Closed in the meantime: nobody reopens it, and people are told once.
          .where(and(eq(missions.id, mission.id), liveMission()))
          .returning({ id: missions.id });
        if (!row) return false;
        if (skillIds) {
          await tx.delete(missionSkills).where(eq(missionSkills.missionId, mission.id));
          if (skillIds.length > 0) {
            await tx
              .insert(missionSkills)
              .values(skillIds.map((skillId) => ({ missionId: mission.id, skillId })));
          }
        }
        return true;
      });
      if (!saved) {
        return reply.code(409).send({ error: "mission_closed" });
      }

      if (closing) {
        const members = await membersToTellOfClosing(db!, mission.id);
        void notifyMissionMembers(db!, members, {
          event: closing === "cancelled" ? "cancelled" : "closed",
          mission: { ...mission, title: body.title ?? mission.title },
          actor: { id: viewer.id, name: "" },
        });
      }
      return { item: (await loadMission(db!, mission.id, viewer.id))! };
    },
  );

  app.delete(
    "/missions/:id",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id } = request.params as { id: string };
      const mission = await findMission(db!, id);
      if (!mission) {
        return reply.code(404).send({ error: "mission_not_found" });
      }
      if (mission.authorId !== viewer.id) {
        return reply.code(403).send({ error: "forbidden" });
      }
      const refusal = await db!.transaction(async (tx) => {
        // The lock that accepting takes: nobody is accepted while it disappears.
        await tx
          .select({ id: missions.id })
          .from(missions)
          .where(eq(missions.id, mission.id))
          .for("update");
        // ADR 0010 §6: once validated, a mission can only be cancelled.
        const [validated] = await tx
          .select({ id: experienceCertifications.id })
          .from(experienceCertifications)
          .where(eq(experienceCertifications.missionId, mission.id))
          .limit(1);
        if (validated) return "mission_has_certifications";
        // Slice 7: their work would vanish without a word. Cancelling tells them.
        const [participant] = await tx
          .select({ id: missionApplications.id })
          .from(missionApplications)
          .where(
            and(
              eq(missionApplications.missionId, mission.id),
              eq(missionApplications.status, "accepted"),
            ),
          )
          .limit(1);
        if (participant) return "mission_has_participants";
        await tx.delete(missions).where(eq(missions.id, mission.id));
        return null;
      });
      if (refusal) {
        return reply.code(409).send({ error: refusal });
      }
      void reply.code(204);
      return;
    },
  );

  app.post(
    "/missions/:id/applications",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<MissionApplicationResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id } = request.params as { id: string };
      const mission = await findMission(db!, id);
      if (!mission || !canSee(mission, viewer)) {
        return reply.code(404).send({ error: "mission_not_found" });
      }
      if (mission.authorId === viewer.id) {
        return reply.code(400).send({ error: "own_mission" });
      }
      // Slice 11: they are already chosen, the page offers to join.
      if (await hasPendingInvitation(db!, mission.id, viewer.id)) {
        return reply.code(409).send({ error: "invitation_pending" });
      }
      if (mission.status !== "open" || mission.hiddenAt) {
        return reply.code(409).send({ error: "mission_not_open" });
      }
      if (missionHasEnded(mission.endsAt)) {
        return reply.code(409).send({ error: "mission_ended" });
      }
      if (deadlineHasPassed(mission.applyBy)) {
        return reply.code(409).send({ error: "mission_deadline_passed" });
      }
      if ((await acceptedCount(db!, mission.id)) >= mission.places) {
        return reply.code(409).send({ error: "mission_full" });
      }
      if (!canSendWith(await loadBlockState(db!, viewer.id, mission.authorId))) {
        return reply.code(403).send({ error: "blocked" });
      }
      const parsed = createMissionApplicationBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      if (await flagged([parsed.data.message])) {
        return reply.code(422).send({ error: "content_rejected" });
      }

      let applicationId: string;
      try {
        applicationId = await db!.transaction(async (tx) => {
          const [existing] = await tx
            .select()
            .from(missionApplications)
            .where(
              and(
                eq(missionApplications.missionId, mission.id),
                eq(missionApplications.applicantId, viewer.id),
              ),
            )
            .limit(1);
          if (existing && existing.status !== "withdrawn") {
            throw new ConflictError("already_applied");
          }
          if (existing) {
            await tx
              .update(missionApplications)
              .set({
                status: "pending",
                message: parsed.data.message,
                decidedAt: null,
                leftAt: null,
                // The clock of the database, like the answer it is compared to.
                appliedAt: sql`now()`,
                firstAnsweredAt: null,
                joinedByInvitation: false,
                updatedAt: new Date(),
              })
              .where(eq(missionApplications.id, existing.id));
            return existing.id;
          }
          const [row] = await tx
            .insert(missionApplications)
            .values({
              missionId: mission.id,
              applicantId: viewer.id,
              message: parsed.data.message,
            })
            .returning({ id: missionApplications.id });
          return row!.id;
        });
      } catch (error) {
        if (error instanceof ConflictError || isUniqueViolation(error)) {
          return reply.code(409).send({ error: "already_applied" });
        }
        throw error;
      }

      const [item] = await loadApplications(db!, eq(missionApplications.id, applicationId));
      // Slice 6: web push. Never blocks the reply, never throws.
      void notifyMission(db!, {
        event: "application",
        mission,
        recipientId: mission.authorId,
        actor: { id: viewer.id, name: item!.applicant.displayName },
      });
      void reply.code(201);
      return { item: item! };
    },
  );

  /** The applicant withdraws their own application. */
  app.delete(
    "/missions/:id/applications/mine",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id } = request.params as { id: string };
      if (!isUuid(id)) {
        return reply.code(404).send({ error: "application_not_found" });
      }
      const result = await db!.transaction(async (tx) => {
        // Locked: an answer given at the same moment is either seen, or refused.
        const [application] = await tx
          .select()
          .from(missionApplications)
          .where(
            and(
              eq(missionApplications.missionId, id),
              eq(missionApplications.applicantId, viewer.id),
              ne(missionApplications.status, "withdrawn"),
            ),
          )
          .limit(1)
          .for("update");
        if (!application) return { refusal: { code: 404, error: "application_not_found" } };
        if (await activeValidation(tx, application.id)) {
          return { refusal: { code: 409, error: "already_validated" } };
        }
        const leaving = application.status === "accepted";
        await tx
          .update(missionApplications)
          .set({
            status: "withdrawn",
            ...(leaving ? { leftAt: new Date() } : {}),
            updatedAt: new Date(),
          })
          .where(eq(missionApplications.id, application.id));
        return { applicationId: application.id, leaving };
      });
      if (result.refusal) {
        return reply.code(result.refusal.code).send({ error: result.refusal.error });
      }
      const mission = result.leaving ? await findMission(db!, id) : null;
      // Slice 7: a place is free, which matters only while the mission runs.
      if (mission && !CLOSED_STATUSES.includes(mission.status)) {
        const [item] = await loadApplications(
          db!,
          eq(missionApplications.id, result.applicationId),
        );
        void notifyMission(db!, {
          event: "left",
          mission,
          recipientId: mission.authorId,
          actor: { id: viewer.id, name: item!.applicant.displayName },
        });
      }
      void reply.code(204);
      return;
    },
  );

  /** The author accepts or rejects an application. */
  app.post(
    "/missions/:id/applications/:applicationId/decision",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<MissionApplicationResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id, applicationId } = request.params as {
        id: string;
        applicationId: string;
      };
      const mission = await findMission(db!, id);
      const application = mission
        ? await findApplication(db!, mission.id, applicationId)
        : null;
      if (!mission || !application) {
        return reply.code(404).send({ error: "application_not_found" });
      }
      if (mission.authorId !== viewer.id) {
        return reply.code(403).send({ error: "forbidden" });
      }
      const parsed = missionApplicationDecisionBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      const { decision } = parsed.data;
      if (application.status === "withdrawn") {
        return reply.code(409).send({ error: "application_withdrawn" });
      }
      /** The same answer again is not news: no count, no push. */
      const changed = application.status !== decision;

      try {
        await db!.transaction(async (tx) => {
          if (decision === "accepted") {
            if (CLOSED_STATUSES.includes(mission.status)) {
              throw new ConflictError("mission_closed");
            }
            if (mission.hiddenAt) throw new ConflictError("mission_hidden");
            if (application.status !== "accepted") {
              // Lock the mission row so two accepts cannot both take the last place,
              // and nobody joins a mission that is being closed or deleted.
              const [locked] = await tx
                .select({ status: missions.status, places: missions.places })
                .from(missions)
                .where(eq(missions.id, mission.id))
                .for("update");
              if (!locked || CLOSED_STATUSES.includes(locked.status)) {
                throw new ConflictError("mission_closed");
              }
              const [accepted] = await tx
                .select({ value: count() })
                .from(missionApplications)
                .where(
                  and(
                    eq(missionApplications.missionId, mission.id),
                    eq(missionApplications.status, "accepted"),
                  ),
                );
              if ((accepted?.value ?? 0) >= locked.places) {
                throw new ConflictError("mission_full");
              }
            }
          } else {
            const [validation] = await tx
              .select({ id: experienceCertifications.id })
              .from(experienceCertifications)
              .where(
                and(
                  eq(experienceCertifications.applicationId, application.id),
                  isNull(experienceCertifications.revokedAt),
                ),
              )
              .limit(1);
            if (validation) throw new ConflictError("already_validated");
          }
          if (!changed) return;
          const [answered] = await tx
            .update(missionApplications)
            .set({
              status: decision,
              decidedAt: new Date(),
              firstAnsweredAt: firstAnswer(),
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(missionApplications.id, application.id),
                ne(missionApplications.status, "withdrawn"),
              ),
            )
            .returning({ id: missionApplications.id });
          if (!answered) throw new ConflictError("application_withdrawn");
        });
      } catch (error) {
        if (error instanceof ConflictError) {
          return reply.code(409).send({ error: error.code });
        }
        throw error;
      }

      if (changed) {
        void notifyMission(db!, {
          event: "answer",
          mission,
          recipientId: application.applicantId,
          actor: { id: viewer.id, name: "" },
        });
      }
      const [item] = await loadApplications(db!, eq(missionApplications.id, application.id));
      return { item: item! };
    },
  );

  /** Tells everyone who still waits that they were not selected (slice 10). Can be changed after. */
  app.post(
    "/missions/:id/applications/decline-pending",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<DeclinePendingResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id } = request.params as { id: string };
      const mission = await findMission(db!, id);
      if (!mission) {
        return reply.code(404).send({ error: "mission_not_found" });
      }
      if (mission.authorId !== viewer.id) {
        return reply.code(403).send({ error: "forbidden" });
      }
      const declined = await db!
        .update(missionApplications)
        .set({
          status: "rejected",
          decidedAt: new Date(),
          firstAnsweredAt: firstAnswer(),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(missionApplications.missionId, mission.id),
            eq(missionApplications.status, "pending"),
          ),
        )
        .returning({ recipientId: missionApplications.applicantId });
      // The same push as one answer at a time: it does not say no.
      void notifyMissionMembers(db!, declined, {
        event: "answer",
        mission,
        actor: { id: viewer.id, name: "" },
      });
      return { declined: declined.length };
    },
  );

  /** The accepted applicant sets or clears their deliverable link. */
  app.patch(
    "/missions/:id/applications/:applicationId",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<MissionApplicationResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id, applicationId } = request.params as {
        id: string;
        applicationId: string;
      };
      const application = isUuid(id) ? await findApplication(db!, id, applicationId) : null;
      if (!application) {
        return reply.code(404).send({ error: "application_not_found" });
      }
      if (application.applicantId !== viewer.id) {
        return reply.code(403).send({ error: "forbidden" });
      }
      if (application.status !== "accepted") {
        return reply.code(409).send({ error: "application_not_accepted" });
      }
      const parsed = updateMissionApplicationBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      await db!
        .update(missionApplications)
        .set({ deliverableUrl: parsed.data.deliverableUrl, updatedAt: new Date() })
        .where(eq(missionApplications.id, application.id));

      const [item] = await loadApplications(db!, eq(missionApplications.id, application.id));
      const { deliverableUrl } = parsed.data;
      const mission = await findMission(db!, application.missionId);
      if (mission && deliverableUrl && deliverableUrl !== application.deliverableUrl) {
        void notifyMission(db!, {
          event: "deliverable",
          mission,
          recipientId: mission.authorId,
          actor: { id: viewer.id, name: item!.applicant.displayName },
        });
      }
      return { item: item! };
    },
  );

  /** The author validates one participant: an experience certification (ADR 0010 §3). */
  app.post(
    "/missions/:id/applications/:applicationId/validate",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<MissionApplicationResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id, applicationId } = request.params as {
        id: string;
        applicationId: string;
      };
      const mission = await findMission(db!, id);
      const application = mission
        ? await findApplication(db!, mission.id, applicationId)
        : null;
      if (!mission || !application) {
        return reply.code(404).send({ error: "application_not_found" });
      }
      if (mission.authorId !== viewer.id) {
        return reply.code(403).send({ error: "forbidden" });
      }
      const parsed = validateMissionApplicationBodySchema.safeParse(request.body ?? {});
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      if (application.status !== "accepted") {
        return reply.code(409).send({ error: "application_not_accepted" });
      }
      if (mission.hiddenAt) {
        return reply.code(409).send({ error: "mission_hidden" });
      }
      // Decided 2026-11-24: a cancelled mission still validates delivered work.
      if (mission.status === "cancelled" && !application.deliverableUrl) {
        return reply.code(409).send({ error: "mission_cancelled" });
      }

      const [recent] = await db!
        .select({ value: count() })
        .from(experienceCertifications)
        .where(
          and(
            eq(experienceCertifications.attesterId, viewer.id),
            gt(experienceCertifications.createdAt, new Date(Date.now() - DAY_MS)),
          ),
        );
      if ((recent?.value ?? 0) >= VALIDATIONS_PER_DAY) {
        return reply.code(429).send({ error: "rate_limited" });
      }

      const comment = parsed.data.comment?.trim() || null;
      if (comment && (await flagged([comment]))) {
        return reply.code(422).send({ error: "comment_rejected" });
      }

      try {
        await db!.transaction(async (tx) => {
          const [previous] = await tx
            .select()
            .from(experienceCertifications)
            .where(eq(experienceCertifications.applicationId, application.id))
            .limit(1);
          if (previous && !previous.revokedAt) {
            throw new ConflictError("already_validated");
          }

          let certificationId: string;
          if (previous) {
            await tx
              .update(experienceCertifications)
              .set({
                revokedAt: null,
                comment,
                createdAt: new Date(),
                // Not on-chain yet: start the retry schedule again.
                ...(previous.publishedAt
                  ? {}
                  : { publishAttempts: 0, publishError: null, nextPublishAt: null }),
              })
              .where(eq(experienceCertifications.id, previous.id));
            certificationId = previous.id;
          } else {
            const [inserted] = await tx
              .insert(experienceCertifications)
              .values({
                missionId: mission.id,
                applicationId: application.id,
                recipientId: application.applicantId,
                attesterId: viewer.id,
                comment,
              })
              .returning({ id: experienceCertifications.id });
            certificationId = inserted!.id;
          }

          await tx
            .insert(outboxEvents)
            .values({
              eventType: EXPERIENCE_ATTESTED,
              aggregateId: certificationId,
              payload: {
                id: certificationId,
                missionId: mission.id,
                recipientId: application.applicantId,
                attesterId: viewer.id,
              },
            })
            .onConflictDoNothing();
          if (previous && !previous.publishedAt) {
            // Reopen the event the publisher may have closed on withdrawal (ADR 0010 §5).
            await tx
              .update(outboxEvents)
              .set({ processedAt: null })
              .where(
                and(
                  eq(outboxEvents.eventType, EXPERIENCE_ATTESTED),
                  eq(outboxEvents.aggregateId, certificationId),
                ),
              );
          }

          if (mission.status === "open") {
            await tx
              .update(missions)
              .set({ status: "in_progress", updatedAt: new Date() })
              .where(eq(missions.id, mission.id));
          }
        });
      } catch (error) {
        if (error instanceof ConflictError || isUniqueViolation(error)) {
          return reply.code(409).send({ error: "already_validated" });
        }
        throw error;
      }

      void notifyMission(db!, {
        event: "validated",
        mission,
        recipientId: application.applicantId,
        actor: { id: viewer.id, name: "" },
      });
      const [item] = await loadApplications(db!, eq(missionApplications.id, application.id));
      void reply.code(201);
      return { item: item! };
    },
  );

  /** The author withdraws a validation. Postgres only (ADR 0010 §5). */
  app.delete(
    "/missions/:id/applications/:applicationId/validation",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id, applicationId } = request.params as {
        id: string;
        applicationId: string;
      };
      const mission = await findMission(db!, id);
      const application = mission
        ? await findApplication(db!, mission.id, applicationId)
        : null;
      if (!mission || !application) {
        return reply.code(404).send({ error: "application_not_found" });
      }
      if (mission.authorId !== viewer.id) {
        return reply.code(403).send({ error: "forbidden" });
      }
      const validation = await activeValidation(db!, application.id);
      if (!validation) {
        return reply.code(404).send({ error: "validation_not_found" });
      }
      await db!
        .update(experienceCertifications)
        .set({ revokedAt: new Date() })
        .where(eq(experienceCertifications.id, validation.id));
      void reply.code(204);
      return;
    },
  );

  /** An admin hides a mission, or shows it again (slice 2). Doing it twice changes nothing. */
  for (const [method, hidden] of [
    ["PUT", true],
    ["DELETE", false],
  ] as const) {
    app.route({
      method,
      url: "/admin/missions/:id/hidden",
      preHandler: [app.authenticate],
      handler: async (request, reply) => {
        const viewer = await viewerOrReply(request, reply);
        if (!viewer) return;
        if (viewer.role !== "admin") {
          return reply.code(403).send({ error: "forbidden" });
        }
        const { id } = request.params as { id: string };
        const mission = await findMission(db!, id);
        if (!mission) {
          return reply.code(404).send({ error: "mission_not_found" });
        }
        if (Boolean(mission.hiddenAt) !== hidden) {
          await db!
            .update(missions)
            .set({ hiddenAt: hidden ? new Date() : null, hiddenBy: hidden ? viewer.id : null })
            .where(eq(missions.id, mission.id));
        }
        return reply.code(204).send();
      },
    });
  }

  /** Dashboard board of a mission author: every mission with its applications. */
  app.get(
    "/me/missions",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<MyMissionsResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const items = await loadMissions(db!, {
        where: eq(missions.authorId, viewer.id),
        viewerId: viewer.id,
        limit: 200,
      });
      const applications =
        items.length > 0
          ? await loadApplications(
              db!,
              and(
                inArray(
                  missionApplications.missionId,
                  items.map((m) => m.id),
                ),
                // Slice 7: a participant who left does not vanish from the board.
                or(
                  ne(missionApplications.status, "withdrawn"),
                  isNotNull(missionApplications.leftAt),
                ),
              )!,
            )
          : [];
      // Slice 4: proofs help to choose, so only while there is a choice to make.
      const live = new Map(
        items
          .filter((mission) => mission.status === "open" || mission.status === "in_progress")
          .map((mission) => [mission.id, mission]),
      );
      const judged = applications.filter(
        (a) => live.has(a.missionId) && a.status !== "withdrawn",
      );
      const proofs = await loadMissionProofs(
        db!,
        judged.map((a) => ({
          missionId: a.missionId,
          memberId: a.applicant.id,
          skills: live.get(a.missionId)!.skills,
        })),
      );
      const proofsOf = new Map(judged.map((a, index) => [a.id, proofs[index]!]));
      const board = items.map((mission) => ({
        mission,
        applications: applications
          .filter((a) => a.missionId === mission.id)
          .map((a) => {
            const found = proofsOf.get(a.id);
            return found ? { ...a, proofs: found } : a;
          }),
      }));
      // Slice 5: what waits for the author first, then by date.
      const waiting = board.filter((one) => waitsForAuthor(one.mission, one.applications));
      const rest = board.filter((one) => !waiting.includes(one));
      return {
        items: [...waiting, ...rest],
        answers: await loadAnswerTimes(db!, viewer.id),
      };
    },
  );

  /** Dashboard, applicant side: every application of the viewer. */
  app.get(
    "/me/mission-applications",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<MyMissionApplicationsResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const applications = await loadApplications(
        db!,
        eq(missionApplications.applicantId, viewer.id),
      );
      if (applications.length === 0) return { items: [] };
      const missionsById = new Map(
        (
          await loadMissions(db!, {
            where: and(
              inArray(
                missions.id,
                applications.map((a) => a.missionId),
              ),
              isNull(missions.hiddenAt),
            ),
            viewerId: viewer.id,
            limit: 500,
          })
        ).map((m) => [m.id, m]),
      );
      const unseen = await unseenMissionAnswers(db!, viewer.id);
      return {
        items: applications
          .filter((application) => missionsById.has(application.missionId))
          .reverse()
          .map((application) => ({
            mission: missionsById.get(application.missionId)!,
            application:
              unseen.has(application.id) ? { ...application, unseen: true as const } : application,
          })),
      };
    },
  );

  app.post(
    "/me/mission-applications/seen",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      await markMissionAnswersSeen(db!, viewer.id);
      return reply.code(204).send();
    },
  );

  /** Profile "Missions posted" card (slice 10). Public: anyone can check the facts. */
  app.get("/users/:id/missions", async (request, reply): Promise<UserMissionsResponse | void> => {
    if (!db) {
      return reply.code(503).send({ error: "database_unavailable" });
    }
    const { id } = request.params as { id: string };
    const user = isUuid(id) ? await loadUserById(db, id) : null;
    if (!user) {
      return reply.code(404).send({ error: "user_not_found" });
    }
    const [record, items] = await Promise.all([
      loadAuthorRecord(db, user.id),
      loadMissions(db, {
        where: and(
          eq(missions.authorId, user.id),
          isNull(missions.hiddenAt),
          ne(missions.status, "cancelled"),
        ),
        limit: PROFILE_MISSIONS,
      }),
    ]);
    return { record, items };
  });

  /** Profile "Experience" card. Public, like the skill +1s. */
  app.get(
    "/users/:id/experiences",
    async (request, reply): Promise<UserExperiencesResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const { id } = request.params as { id: string };
      const user = isUuid(id) ? await loadUserById(db, id) : null;
      if (!user) {
        return reply.code(404).send({ error: "user_not_found" });
      }
      return { items: await loadUserExperiences(db, user.id) };
    },
  );
}
