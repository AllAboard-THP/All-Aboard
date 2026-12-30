/** Connections between members, their crew (Docs/product/connections.md, slice 3). */
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type {
  CreateChatReportResponse,
  MyConnectionsResponse,
  MyConnectionsState,
  UserConnectionResponse,
  UserConnectionsResponse,
} from "@allaboard/types";

import type { EvaluateModerationFn } from "../agent/moderation.js";
import { isUuid } from "../auth/passkey/config.js";
import type { AppDatabase } from "../db/client.js";
import { getJwtUser } from "../lib/auth-helpers.js";
import {
  canSeeCrew,
  CONNECTIONS_PAGE_SIZE,
  findConnection,
  loadVisibleCrew,
  markConnectionAnswersSeen,
  pairState,
} from "../lib/connections.js";
import { Refusal } from "../lib/project-change.js";
import { createConnectionBodySchema, updateConnectionBodySchema } from "../lib/schemas.js";
import {
  blockUser,
  createConnectionReportBodySchema,
  findOpenReportOnConnection,
  insertChatReport,
} from "../services/chat-safety.js";
import {
  answerConnection,
  endConnection,
  loadMyConnections,
  loadUserConnection,
  requestConnection,
} from "../services/connections.js";
import { contentShouldBeFlagged } from "../services/profanity.js";
import { loadUserById, loadUserFromJwtSub } from "../services/user-profile.js";

const parsePage = (page: string | undefined) =>
  Math.min(500, Math.max(1, Number.parseInt(page ?? "1", 10) || 1));

const STATES = new Set<MyConnectionsState>(["accepted", "incoming", "outgoing"]);

export function registerConnectionRoutes(
  app: FastifyInstance,
  db: AppDatabase | null,
  evaluateModeration: EvaluateModerationFn,
) {
  const authenticated = { preHandler: [app.authenticate] };

  async function viewerOrReply(request: FastifyRequest, reply: FastifyReply) {
    if (!db) {
      void reply.code(503).send({ error: "database_unavailable" });
      return null;
    }
    const viewer = await loadUserFromJwtSub(db, getJwtUser(request).sub);
    if (!viewer) void reply.code(404).send({ error: "user_not_found" });
    return viewer;
  }

  /** The viewer and the member of the path, who is someone else. */
  async function pairOrReply(request: FastifyRequest, reply: FastifyReply) {
    const viewer = await viewerOrReply(request, reply);
    if (!viewer) return null;
    const { id } = request.params as { id: string };
    const other = isUuid(id) ? await loadUserById(db!, id) : null;
    if (!other) {
      void reply.code(404).send({ error: "user_not_found" });
      return null;
    }
    if (other.id === viewer.id) {
      void reply.code(400).send({ error: "self_connection" });
      return null;
    }
    return { viewer, other };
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

  app.get(
    "/me/connections",
    authenticated,
    async (request, reply): Promise<MyConnectionsResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const query = request.query as { state?: string; page?: string };
      const state = (query.state ?? "accepted") as MyConnectionsState;
      if (!STATES.has(state)) return reply.code(400).send({ error: "invalid_state" });
      return loadMyConnections(db!, viewer.id, state, parsePage(query.page));
    },
  );

  /** The acceptances are on screen: takes them off the sidebar count. */
  app.post("/me/connections/seen", authenticated, async (request, reply) => {
    const viewer = await viewerOrReply(request, reply);
    if (!viewer) return;
    await markConnectionAnswersSeen(db!, viewer.id);
    return reply.code(204).send();
  });

  app.get(
    "/users/:id/connection",
    authenticated,
    async (request, reply): Promise<UserConnectionResponse | void> => {
      const pair = await pairOrReply(request, reply);
      if (!pair) return;
      return loadUserConnection(db!, pair.viewer.id, pair.other);
    },
  );

  /** Slice 4: the crew of a member, for the people in it. One's own is on `/me/connections`. */
  app.get(
    "/users/:id/connections",
    authenticated,
    async (request, reply): Promise<UserConnectionsResponse | void> => {
      const pair = await pairOrReply(request, reply);
      if (!pair) return;
      const { viewer, other } = pair;
      if (!(await canSeeCrew(db!, viewer.id, other))) {
        return reply.code(403).send({ error: "forbidden" });
      }
      const page = parsePage((request.query as { page?: string }).page);
      const { items, hasMore } = await loadVisibleCrew(db!, viewer.id, other.id, page);
      return { items, pagination: { page, limit: CONNECTIONS_PAGE_SIZE, hasMore } };
    },
  );

  app.post(
    "/users/:id/connection",
    authenticated,
    async (request, reply): Promise<UserConnectionResponse | void> => {
      const pair = await pairOrReply(request, reply);
      if (!pair) return;
      const { viewer, other } = pair;
      const parsed = createConnectionBodySchema.safeParse(request.body ?? {});
      if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });

      let connected = false;
      const done = await doneOrReply(reply, async () => {
        const result = await requestConnection(
          db!,
          viewer.id,
          other,
          parsed.data.note,
          async (note) => !(await contentShouldBeFlagged(db!, note, evaluateModeration)),
        );
        connected = result === "connected";
      });
      if (!done) return;
      return reply
        .code(connected ? 200 : 201)
        .send(await loadUserConnection(db!, viewer.id, other));
    },
  );

  app.patch(
    "/users/:id/connection",
    authenticated,
    async (request, reply): Promise<UserConnectionResponse | void> => {
      const pair = await pairOrReply(request, reply);
      if (!pair) return;
      const { viewer, other } = pair;
      const parsed = updateConnectionBodySchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
      const done = await doneOrReply(reply, () =>
        answerConnection(db!, viewer.id, other.id, parsed.data.status),
      );
      if (!done) return;
      return loadUserConnection(db!, viewer.id, other);
    },
  );

  app.delete("/users/:id/connection", authenticated, async (request, reply) => {
    const pair = await pairOrReply(request, reply);
    if (!pair) return;
    const done = await doneOrReply(reply, () => endConnection(db!, pair.viewer.id, pair.other.id));
    if (!done) return;
    return reply.code(204).send();
  });

  /** Same reasons and same admin page as the chat. The author of the request is not told. */
  app.post(
    "/users/:id/connection/reports",
    authenticated,
    async (request, reply): Promise<CreateChatReportResponse | void> => {
      const pair = await pairOrReply(request, reply);
      if (!pair) return;
      const { viewer, other } = pair;
      const parsed = createConnectionReportBodySchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
      const row = await findConnection(db!, viewer.id, other.id);
      if (!row || pairState(row, viewer.id).state !== "incoming") {
        return reply.code(409).send({ error: "request_not_pending" });
      }
      if (await findOpenReportOnConnection(db!, viewer.id, other.id)) {
        return reply.code(409).send({ error: "already_reported" });
      }
      const { reason, details, block } = parsed.data;
      const report = await insertChatReport(db!, {
        reporterId: viewer.id,
        reportedUserId: other.id,
        connectionRequest: row,
        reason,
        details,
      });
      if (block) await blockUser(db!, viewer.id, other.id);
      request.log.info(
        { reportId: report.id, reason, withNote: Boolean(row.note) },
        "connection request report created",
      );
      return reply.code(201).send({
        item: { id: report.id, status: report.status, createdAt: report.createdAt.toISOString() },
        blocked: Boolean(block),
      });
    },
  );
}
