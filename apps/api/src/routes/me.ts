import type { FastifyInstance } from "fastify";
import type { MeBadgesResponse, MyHelpRequestsResponse } from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import {
  getJwtUser,
  resolveAuthenticatedUser,
  userAuthorIdKeys,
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
import { countInvitations } from "../lib/project-team.js";
import { countUnreadMessagesForUser } from "../services/conversations.js";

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
        userAuthorIdKeys(authUser),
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
      ] = await Promise.all([
        countUnreadMessagesForUser(db, authUser.id),
        countAnsweredHelpRequestsForAuthor(db, userAuthorIdKeys(authUser)),
        countInvitations(db, authUser.id),
        countWaitingApplications(db, authUser.id),
        countUnseenAnswers(db, authUser.id),
        countMissionApplicationsToAnswer(db, authUser.id),
        countMissionDeliverables(db, authUser.id),
        unseenMissionAnswers(db, authUser.id).then((ids) => ids.size),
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
        userAuthorIdKeys(authUser),
      );
      return { items };
    },
  );
}
