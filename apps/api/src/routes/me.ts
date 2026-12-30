import type { FastifyInstance } from "fastify";
import type { MeBadgesResponse, MyHelpRequestsResponse } from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import {
  getJwtUser,
  resolveAuthenticatedUser,
} from "../lib/auth-helpers.js";
import {
  countAnsweredHelpRequestsForAuthor,
  fetchBookmarkedHelpRequests,
  fetchHelpRequestsForAuthor,
} from "../lib/help-request-query.js";
import { countUnseenAnswers, countWaitingApplications } from "../lib/project-spots.js";
import {
  countMissionApplicationsToAnswer,
  countMissionDeliverables,
  unseenMissionAnswers,
} from "../lib/mission-counts.js";
import { newMissionsFor } from "../lib/mission-alerts.js";
import { openInvitationsOf } from "../lib/mission-invitations.js";
import { countConnectionAnswers, countConnectionRequests } from "../lib/connections.js";
import { countInvitations } from "../lib/project-team.js";
import { countUnreadMessagesForUser } from "../services/conversations.js";
import { countMessageRequests } from "../services/message-requests.js";

export function registerMeRoutes(
  app: FastifyInstance,
  db: AppDatabase | null,
) {
  app.get(
    "/me/help-requests",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<MyHelpRequestsResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const jwtUser = getJwtUser(request);
      const authUser = await resolveAuthenticatedUser(
        db,
        jwtUser.sub,
        jwtUser.role,
      );
      if (!authUser) {
        return reply.code(401).send({ error: "unauthorized" });
      }
      const items = await fetchHelpRequestsForAuthor(
        db,
        authUser.id,
      );
      return { items };
    },
  );

  app.get(
    "/me/badges",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<MeBadgesResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const jwtUser = getJwtUser(request);
      const authUser = await resolveAuthenticatedUser(
        db,
        jwtUser.sub,
        jwtUser.role,
      );
      if (!authUser) {
        return reply.code(401).send({ error: "unauthorized" });
      }
      const [
        unreadMessages,
        answeredHelpRequests,
        projectInvitations,
        projectApplications,
        projectAnswers,
        missionApplications,
        missionDeliverables,
        missionAnswers,
        missionAlerts,
        missionInvitations,
        messageRequests,
        connectionRequests,
        connectionAnswers,
      ] = await Promise.all([
        countUnreadMessagesForUser(db, authUser.id),
        countAnsweredHelpRequestsForAuthor(db, authUser.id),
        countInvitations(db, authUser.id),
        countWaitingApplications(db, authUser.id),
        countUnseenAnswers(db, authUser.id),
        countMissionApplicationsToAnswer(db, authUser.id),
        countMissionDeliverables(db, authUser.id),
        unseenMissionAnswers(db, authUser.id).then((ids) => ids.size),
        newMissionsFor(db, authUser.id).then((ids) => ids.size),
        openInvitationsOf(db, authUser.id).then((open) => open.length),
        countMessageRequests(db, authUser.id),
        countConnectionRequests(db, authUser.id),
        countConnectionAnswers(db, authUser.id),
      ]);
      return {
        unreadMessages,
        answeredHelpRequests,
        projectInvitations,
        projectApplications,
        projectAnswers,
        missionApplications,
        missionDeliverables,
        missionAnswers,
        missionAlerts,
        missionInvitations,
        messageRequests,
        connectionRequests,
        connectionAnswers,
      };
    },
  );

  app.get(
    "/me/bookmarks",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<MyHelpRequestsResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const jwtUser = getJwtUser(request);
      const authUser = await resolveAuthenticatedUser(
        db,
        jwtUser.sub,
        jwtUser.role,
      );
      if (!authUser) {
        return reply.code(401).send({ error: "unauthorized" });
      }
      const items = await fetchBookmarkedHelpRequests(
        db,
        authUser.id,
      );
      return { items };
    },
  );
}
