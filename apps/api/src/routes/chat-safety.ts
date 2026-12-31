import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type {
  AdminChatReportsResponse,
  ChatReportStatus,
  CreateChatReportResponse,
  MyBlocksResponse,
  UpdateAdminChatReportResponse,
  UserBlockResponse,
  UserContactResponse,
} from "@allaboard/types";

import { isUuid } from "../auth/passkey/config.js";
import type { AppDatabase } from "../db/client.js";
import { getJwtUser, isAdminRole, roleFromJwtClaims } from "../lib/auth-helpers.js";
import { broadcastChatEvent, broadcastInboxChanged } from "../services/chat-broadcast.js";
import {
  blockUser,
  createChatReportBodySchema,
  eraseReportedNote,
  findChatReport,
  findOpenReportOnMessage,
  insertChatReport,
  loadAdminChatReports,
  loadBlockedMembers,
  setChatReportStatus,
  unblockUser,
  updateChatReportBodySchema,
} from "../services/chat-safety.js";
import {
  deleteMessage,
  isConversationParticipant,
  loadOtherParticipant,
  loadUserContact,
  removeMessageMedia,
} from "../services/conversations.js";
import { findMessageInConversation } from "../services/message-annotations.js";
import { loadUserById, loadUserFromJwtSub } from "../services/user-profile.js";

const REPORT_STATUSES = new Set<ChatReportStatus>(["open", "resolved", "dismissed"]);

/**
 * #241 — reports and blocks in the chat, and the admin side of reports.
 * Spec: Docs/product/messaging-essentials.md (section 1.4).
 */
export function registerChatSafetyRoutes(app: FastifyInstance, db: AppDatabase | null) {
  async function viewerOrReply(request: FastifyRequest, reply: FastifyReply) {
    if (!db) {
      await reply.code(503).send({ error: "database_unavailable" });
      return null;
    }
    const viewer = await loadUserFromJwtSub(db, getJwtUser(request).sub);
    if (!viewer) {
      await reply.code(404).send({ error: "user_not_found" });
      return null;
    }
    return viewer;
  }

  async function adminOrReply(request: FastifyRequest, reply: FastifyReply) {
    const jwtUser = getJwtUser(request);
    if (!isAdminRole(roleFromJwtClaims(jwtUser.sub, jwtUser.role))) {
      await reply.code(403).send({ error: "forbidden" });
      return null;
    }
    return viewerOrReply(request, reply);
  }

  app.post(
    "/conversations/:id/reports",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<CreateChatReportResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id: conversationId } = request.params as { id: string };
      if (!isUuid(conversationId)) {
        return reply.code(404).send({ error: "conversation_not_found" });
      }
      if (!(await isConversationParticipant(db!, conversationId, viewer.id))) {
        return reply.code(403).send({ error: "forbidden" });
      }
      const parsed = createChatReportBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      const other = await loadOtherParticipant(db!, conversationId, viewer.id);
      if (!other) {
        return reply.code(404).send({ error: "conversation_not_found" });
      }

      let message = null;
      if (parsed.data.messageId) {
        message = await findMessageInConversation(db!, conversationId, parsed.data.messageId);
        if (!message) {
          return reply.code(404).send({ error: "message_not_found" });
        }
        if (message.userId === viewer.id) {
          return reply.code(400).send({ error: "cannot_report_own_message" });
        }
        if (message.deletedAt) {
          return reply.code(409).send({ error: "message_deleted" });
        }
        if (await findOpenReportOnMessage(db!, viewer.id, message.id)) {
          return reply.code(409).send({ error: "already_reported" });
        }
      }

      const row = await insertChatReport(db!, {
        reporterId: viewer.id,
        reportedUserId: other.id,
        conversationId,
        message,
        reason: parsed.data.reason,
        details: parsed.data.details,
      });
      if (parsed.data.block) {
        await blockUser(db!, viewer.id, other.id);
      }
      request.log.info(
        { reportId: row.id, reason: row.reason, withMessage: Boolean(message) },
        "chat report created",
      );
      return reply.code(201).send({
        item: { id: row.id, status: row.status, createdAt: row.createdAt.toISOString() },
        blocked: Boolean(parsed.data.block),
      });
    },
  );

  app.post(
    "/users/:id/block",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<UserBlockResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id } = request.params as { id: string };
      if (!isUuid(id) || !(await loadUserById(db!, id))) {
        return reply.code(404).send({ error: "user_not_found" });
      }
      if (id === viewer.id) {
        return reply.code(400).send({ error: "cannot_block_self" });
      }
      await blockUser(db!, viewer.id, id);
      return { blocked: true };
    },
  );

  app.delete(
    "/users/:id/block",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<UserBlockResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id } = request.params as { id: string };
      if (!isUuid(id)) {
        return reply.code(404).send({ error: "user_not_found" });
      }
      await unblockUser(db!, viewer.id, id);
      return { blocked: false };
    },
  );

  /** connections.md, slice 2: the people the viewer blocked. */
  app.get(
    "/me/blocks",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<MyBlocksResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      return { items: await loadBlockedMembers(db!, viewer.id) };
    },
  );

  /** connections.md, slice 2: write, report or unblock, from a member's profile. */
  app.get(
    "/users/:id/contact",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<UserContactResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id } = request.params as { id: string };
      const other = isUuid(id) ? await loadUserById(db!, id) : null;
      if (!other) {
        return reply.code(404).send({ error: "user_not_found" });
      }
      if (other.id === viewer.id) {
        return reply.code(400).send({ error: "cannot_message_self" });
      }
      return loadUserContact(db!, viewer.id, other);
    },
  );

  app.get(
    "/admin/chat-reports",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<AdminChatReportsResponse | void> => {
      if (!(await adminOrReply(request, reply))) return;
      const { status = "open" } = request.query as { status?: string };
      if (status !== "all" && !REPORT_STATUSES.has(status as ChatReportStatus)) {
        return reply.code(400).send({ error: "invalid_status" });
      }
      const items = await loadAdminChatReports(db!, {
        ...(status === "all" ? {} : { status: status as ChatReportStatus }),
      });
      return { items };
    },
  );

  app.patch(
    "/admin/chat-reports/:id",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<UpdateAdminChatReportResponse | void> => {
      const admin = await adminOrReply(request, reply);
      if (!admin) return;
      const { id } = request.params as { id: string };
      const report = isUuid(id) ? await findChatReport(db!, id) : null;
      if (!report) {
        return reply.code(404).send({ error: "report_not_found" });
      }
      const parsed = updateChatReportBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }

      // Close the report first, so the media it kept as evidence can go too.
      await setChatReportStatus(db!, report.id, parsed.data.status, admin.id);

      if (parsed.data.deleteMessage && report.source === "connection_request") {
        await eraseReportedNote(db!, report);
      }
      const { conversationId } = report;
      if (parsed.data.deleteMessage && report.messageId && conversationId) {
        const message = await findMessageInConversation(db!, conversationId, report.messageId);
        if (message && !message.deletedAt) {
          try {
            const result = await deleteMessage(db!, message);
            await removeMessageMedia(db!, result.attachmentKey, request.log);
            broadcastChatEvent(conversationId, {
              type: "message.deleted",
              conversationId,
              messageId: message.id,
              deletedAt: result.message.deletedAt!,
            });
            broadcastInboxChanged([report.reporterId, report.reportedUserId], conversationId);
          } catch (error) {
            if (!(error instanceof Error && error.message === "message_already_deleted")) {
              throw error;
            }
          }
        }
      }
      request.log.info(
        {
          reportId: report.id,
          status: parsed.data.status,
          deleteMessage: Boolean(parsed.data.deleteMessage),
        },
        "chat report handled",
      );

      const [item] = await loadAdminChatReports(db!, { ids: [report.id] });
      return { item: item! };
    },
  );
}
