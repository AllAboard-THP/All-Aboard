/** Alerts about new missions (Docs/product/missions.md, slice 8). */
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { MissionAlertReachResponse, MissionAlertsResponse } from "@allaboard/types";

import { isUuid } from "../auth/passkey/config.js";
import type { AppDatabase } from "../db/client.js";
import { canPostMissions, getJwtUser, resolveAuthenticatedUser } from "../lib/auth-helpers.js";
import {
  loadMissionAlerts,
  markMissionAlertsSeen,
  missionAlertReach,
  setMissionAlert,
} from "../lib/mission-alerts.js";

/** Skills a mission can list. */
const SKILLS_MAX = 10;

export function registerMissionAlertRoutes(app: FastifyInstance, db: AppDatabase | null) {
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

  /** The skills the viewer has an alert for. Nobody else can read them. */
  app.get(
    "/me/mission-alerts",
    authenticated,
    async (request, reply): Promise<MissionAlertsResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      return { items: await loadMissionAlerts(db!, viewer.id) };
    },
  );

  for (const [method, on] of [
    ["PUT", true],
    ["DELETE", false],
  ] as const) {
    app.route({
      method,
      url: "/me/mission-alerts/:skillId",
      ...authenticated,
      handler: async (request, reply) => {
        const viewer = await viewerOrReply(request, reply);
        if (!viewer) return;
        const { skillId } = request.params as { skillId: string };
        if (!isUuid(skillId) || !(await setMissionAlert(db!, viewer.id, skillId, on))) {
          return reply.code(404).send({ error: "skill_not_found" });
        }
        return reply.code(204).send();
      },
    });
  }

  app.post("/me/mission-alerts/seen", authenticated, async (request, reply) => {
    const viewer = await viewerOrReply(request, reply);
    if (!viewer) return;
    await markMissionAlertsSeen(db!, viewer.id);
    return reply.code(204).send();
  });

  /** For the form: how many members a mission with these skills would reach. */
  app.get(
    "/missions/alert-reach",
    authenticated,
    async (request, reply): Promise<MissionAlertReachResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      if (!canPostMissions(viewer.role)) return reply.code(403).send({ error: "mentor_only" });
      const { skillIds: raw } = request.query as { skillIds?: unknown };
      const skillIds = typeof raw === "string" && raw ? [...new Set(raw.split(","))] : [];
      if (skillIds.length > SKILLS_MAX || !skillIds.every(isUuid)) {
        return reply.code(400).send({ error: "invalid_query" });
      }
      const members = await missionAlertReach(db!, skillIds, viewer.id);
      return members === undefined ? {} : { members };
    },
  );
}
