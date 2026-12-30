/** Inviting past participants to a mission (Docs/product/missions.md, slice 11). */
import { eq, inArray } from "drizzle-orm";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type {
  MissionInvitationsResponse,
  MyMissionInvitationsResponse,
} from "@allaboard/types";

import { isUuid } from "../auth/passkey/config.js";
import type { AppDatabase } from "../db/client.js";
import { missions } from "../db/schema.js";
import { getJwtUser, resolveAuthenticatedUser } from "../lib/auth-helpers.js";
import {
  cancelMissionInvitation,
  declineMissionInvitation,
  inviteToMission,
  joinMissionByInvitation,
  loadInvitationCandidates,
  loadInvitations,
  missionJoinBlocker,
  openInvitationsOf,
  wasParticipant,
} from "../lib/mission-invitations.js";
import { loadMissions } from "../lib/missions-query.js";
import { Refusal } from "../lib/project-change.js";
import {
  answerMissionInvitationBodySchema,
  createMissionInvitationBodySchema,
} from "../lib/schemas.js";
import { displayNameFromUser } from "../lib/user-mappers.js";
import { canSendWith, loadBlockState } from "../services/chat-safety.js";
import { notifyMission } from "../services/mission-push.js";
import { loadUserById } from "../services/user-profile.js";

export function registerMissionInvitationRoutes(app: FastifyInstance, db: AppDatabase | null) {
  const authenticated = { preHandler: [app.authenticate] };

  async function viewerOrReply(request: FastifyRequest, reply: FastifyReply) {
    if (!db) {
      void reply.code(503).send({ error: "database_unavailable" });
      return null;
    }
    const jwtUser = getJwtUser(request);
    const viewer = await resolveAuthenticatedUser(db, jwtUser.sub, jwtUser.role);
    if (!viewer) void reply.code(401).send({ error: "unauthorized" });
    return viewer;
  }

  async function findMission(request: FastifyRequest) {
    const { id } = request.params as { id: string };
    if (!isUuid(id)) return null;
    const [row] = await db!.select().from(missions).where(eq(missions.id, id)).limit(1);
    return row ?? null;
  }

  /** The viewer and their mission. Admins can read it, not act on it. */
  async function authorOrReply(request: FastifyRequest, reply: FastifyReply, adminToo = false) {
    const viewer = await viewerOrReply(request, reply);
    if (!viewer) return null;
    const mission = await findMission(request);
    if (!mission) {
      void reply.code(404).send({ error: "mission_not_found" });
      return null;
    }
    if (mission.authorId !== viewer.id && !(adminToo && viewer.role === "admin")) {
      void reply.code(403).send({ error: "forbidden" });
      return null;
    }
    return { viewer, mission };
  }

  /** False once a refusal has been sent. */
  async function doneOrReply(reply: FastifyReply, change: () => Promise<void>): Promise<boolean> {
    try {
      await change();
      return true;
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      void reply.code(error.status).send({ error: error.code });
      return false;
    }
  }

  const nameOf = async (id: string) => {
    const user = await loadUserById(db!, id);
    return user ? displayNameFromUser(user) : "";
  };

  app.get(
    "/missions/:id/invitations",
    authenticated,
    async (request, reply): Promise<MissionInvitationsResponse | void> => {
      const found = await authorOrReply(request, reply, true);
      if (!found) return;
      const { viewer, mission } = found;
      const isAuthor = mission.authorId === viewer.id;
      const [items, blocker] = await Promise.all([
        loadInvitations(db!, mission.id),
        missionJoinBlocker(db!, mission),
      ]);
      return {
        items,
        candidates: isAuthor && !blocker ? await loadInvitationCandidates(db!, mission) : [],
        ...(blocker ? { blocker } : {}),
      };
    },
  );

  app.post("/missions/:id/invitations", authenticated, async (request, reply) => {
    const found = await authorOrReply(request, reply);
    if (!found) return;
    const { viewer, mission } = found;
    const parsed = createMissionInvitationBodySchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
    const { userId } = parsed.data;
    if (!canSendWith(await loadBlockState(db!, viewer.id, userId))) {
      return reply.code(403).send({ error: "blocked" });
    }
    // Also the answer for an id that does not exist.
    if (!(await wasParticipant(db!, viewer.id, userId, mission.id))) {
      return reply.code(403).send({ error: "not_a_past_participant" });
    }
    const blocker = await missionJoinBlocker(db!, mission);
    if (blocker) return reply.code(409).send({ error: blocker });
    if (!(await doneOrReply(reply, () => inviteToMission(db!, mission, userId)))) return;
    void notifyMission(db!, {
      event: "invited",
      mission,
      recipientId: userId,
      actor: { id: viewer.id, name: await nameOf(viewer.id) },
    });
    return reply.code(204).send();
  });

  app.delete("/missions/:id/invitations/:userId", authenticated, async (request, reply) => {
    const found = await authorOrReply(request, reply);
    if (!found) return;
    const { userId } = request.params as { userId: string };
    if (!isUuid(userId) || !(await cancelMissionInvitation(db!, found.mission.id, userId))) {
      return reply.code(409).send({ error: "invitation_not_pending" });
    }
    return reply.code(204).send();
  });

  /** The invited person joins, or says no. */
  app.patch("/missions/:id/invitations/mine", authenticated, async (request, reply) => {
    const viewer = await viewerOrReply(request, reply);
    if (!viewer) return;
    const mission = await findMission(request);
    if (!mission || mission.hiddenAt) {
      return reply.code(404).send({ error: "mission_not_found" });
    }
    const parsed = answerMissionInvitationBodySchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
    const joins = parsed.data.status === "accepted";
    const done = await doneOrReply(reply, () =>
      joins ?
        joinMissionByInvitation(db!, mission.id, viewer.id)
      : declineMissionInvitation(db!, mission.id, viewer.id),
    );
    if (!done) return;
    // Someone who says no shows on the page, without a push.
    if (joins) {
      void notifyMission(db!, {
        event: "joined",
        mission,
        recipientId: mission.authorId,
        actor: { id: viewer.id, name: await nameOf(viewer.id) },
      });
    }
    return reply.code(204).send();
  });

  app.get(
    "/me/mission-invitations",
    authenticated,
    async (request, reply): Promise<MyMissionInvitationsResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const open = await openInvitationsOf(db!, viewer.id);
      if (open.length === 0) return { items: [] };
      const found = await loadMissions(db!, {
        where: inArray(
          missions.id,
          open.map((one) => one.missionId),
        ),
        viewerId: viewer.id,
      });
      const byId = new Map(found.map((mission) => [mission.id, mission]));
      return {
        items: open.flatMap(({ missionId, invitedAt }) => {
          const mission = byId.get(missionId);
          return mission ? [{ mission, invitedAt: invitedAt.toISOString() }] : [];
        }),
      };
    },
  );
}
