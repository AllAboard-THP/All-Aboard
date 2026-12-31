import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type {
  ConversationsListResponse,
  ConversationWsTokenResponse,
  CreateConversationResponse,
  CreateMessageResponse,
  DeleteMessageResponse,
  ConversationSearchResponse,
  MarkConversationReadResponse,
  MessageReactionsResponse,
  UpdateConversationRequestResponse,
  UpdateMessageResponse,
  MessagesListResponse,
} from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import { helpRequests } from "../db/schema.js";
import { eq } from "drizzle-orm";
import { getJwtUser } from "../lib/auth-helpers.js";
import {
  createConversationBodySchema,
  createMessageBodySchema,
  parseMessagesListQuery,
  updateConversationRequestBodySchema,
} from "../lib/schemas.js";
import { displayNameFromUser } from "../lib/user-mappers.js";
import { isUuid } from "../auth/passkey/config.js";
import {
  broadcastChatEvent,
  broadcastChatMessage,
  broadcastInboxChanged,
} from "../services/chat-broadcast.js";
import {
  deleteMessage,
  findDirectConversation,
  findOrCreateDirectConversation,
  isConversationParticipant,
  insertMessage,
  loadInboxForUser,
  loadMessagesAround,
  loadMessagesBefore,
  loadMessagesPage,
  loadOtherParticipant,
  loadParticipantForUser,
  loadThreadRequestFields,
  markConversationReadForUser,
  removeMessageMedia,
  resolveHelpRequestTopic,
  rowToChatMessage,
} from "../services/conversations.js";
import { findMessageInConversation } from "../services/message-annotations.js";
import { notifyChatActivity } from "../services/push.js";
import {
  SEARCH_PAGE_SIZE,
  parseSearchQuery,
  searchConversations,
} from "../services/chat-search.js";
import {
  editTextMessage,
  enrichChatMessages,
  isReactionEmoji,
  loadReactions,
  setReaction,
  updateMessageBodySchema,
} from "../services/message-features.js";
import {
  canSendWith,
  loadBlockState,
} from "../services/chat-safety.js";
import {
  MESSAGE_REQUEST_MAX_LENGTH,
  canContactFirst,
  claimMessageRequest,
  isOpenForBoth,
  loadRequestStates,
  openActedRequests,
  recipientActedFirst,
  setRequestState,
} from "../services/message-requests.js";
import {
  createMediaMessage,
  isMultipartMessageRequest,
  parseMessageMediaMultipart,
} from "../services/message-media-upload.js";
import { loadUserFromJwtSub, loadUserById } from "../services/user-profile.js";

export function registerConversationRoutes(
  app: FastifyInstance,
  db: AppDatabase | null,
) {
  app.get(
    "/conversations",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<ConversationsListResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const jwtUser = getJwtUser(request);
      const viewer = await loadUserFromJwtSub(db, jwtUser.sub);
      if (!viewer) {
        return reply.code(404).send({ error: "user_not_found" });
      }
      await openRequestsOf(viewer.id);
      const { requests } = request.query as { requests?: unknown };
      const items = await loadInboxForUser(
        db,
        viewer.id,
        requests === "ignored" ? "ignored" : "inbox",
      );
      return { items };
    },
  );

  app.post(
    "/conversations",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<CreateConversationResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const parsed = createConversationBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }

      const jwtUser = getJwtUser(request);
      const sender = await loadUserFromJwtSub(db, jwtUser.sub);
      if (!sender) {
        return reply.code(404).send({ error: "user_not_found" });
      }

      const { recipientId, helpRequestId } = parsed.data;
      if (recipientId === sender.id) {
        return reply.code(400).send({ error: "cannot_message_self" });
      }

      const recipient = await loadUserById(db, recipientId);
      if (!recipient) {
        return reply.code(404).send({ error: "recipient_not_found" });
      }

      let topic: string | null = null;
      if (helpRequestId) {
        const hrRows = await db
          .select({ id: helpRequests.id })
          .from(helpRequests)
          .where(eq(helpRequests.id, helpRequestId))
          .limit(1);
        if (hrRows.length === 0) {
          return reply.code(404).send({ error: "help_request_not_found" });
        }
        topic = await resolveHelpRequestTopic(db, helpRequestId);
      }

      // A block (#241) or the recipient's contact setting (connections.md, slice 2)
      // forbids starting a conversation; an existing one stays readable.
      const refusal =
        !canSendWith(await loadBlockState(db, sender.id, recipient.id)) ? "blocked"
        : !(await canContactFirst(db, recipient, sender.id)) ? "contact_not_allowed"
        : null;
      if (refusal && !(await findDirectConversation(db, sender.id, recipient.id))) {
        return reply.code(403).send({ error: refusal });
      }

      const { conversation, created } = await findOrCreateDirectConversation(
        db,
        sender.id,
        recipient.id,
        topic,
      );

      await markConversationReadForUser(db, conversation.id, sender.id);

      const otherParticipant = await loadOtherParticipant(
        db,
        conversation.id,
        sender.id,
      );
      if (!otherParticipant) {
        return reply.code(500).send({ error: "conversation_participant_missing" });
      }

      const item = {
        id: conversation.id,
        topic: conversation.topic ?? undefined,
        updatedAt: conversation.updatedAt.toISOString(),
        otherParticipant: {
          id: otherParticipant.id,
          displayName: displayNameFromUser(otherParticipant),
          avatarUrl: otherParticipant.avatarUrl ?? undefined,
        },
      };

      return reply.code(created ? 201 : 200).send({ item });
    },
  );

  /** #241 lot 3: search message text, annotations and replies in my conversations. */
  app.get(
    "/conversations/search",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<ConversationSearchResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const viewer = await loadUserFromJwtSub(db, getJwtUser(request).sub);
      if (!viewer) {
        return reply.code(404).send({ error: "user_not_found" });
      }
      const query = request.query as { q?: unknown; page?: unknown };
      const q = parseSearchQuery(query.q);
      if (!q) {
        return reply.code(400).send({ error: "invalid_query" });
      }
      const page = Math.min(50, Math.max(1, Number.parseInt(String(query.page ?? "1"), 10) || 1));
      const { items, hasMore } = await searchConversations(db, viewer.id, q, page);
      return { items, pagination: { page, limit: SEARCH_PAGE_SIZE, hasMore } };
    },
  );

  app.get(
    "/conversations/:id/messages",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<MessagesListResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const { id: conversationId } = request.params as { id: string };
      const jwtUser = getJwtUser(request);
      const viewer = await loadUserFromJwtSub(db, jwtUser.sub);
      if (!viewer) {
        return reply.code(404).send({ error: "user_not_found" });
      }

      if (!isUuid(conversationId)) {
        return reply.code(404).send({ error: "conversation_not_found" });
      }
      const allowed = await isConversationParticipant(
        db,
        conversationId,
        viewer.id,
      );
      if (!allowed) {
        return reply.code(403).send({ error: "forbidden" });
      }

      const params = parseMessagesListQuery(
        request.query as Record<string, unknown>,
      );
      // #241 lot 3: `around=<messageId>` opens the thread on a search hit,
      // `before=<messageId>` loads the page of older messages ("load older").
      const { around, before } = request.query as { around?: unknown; before?: unknown };
      let page = params.page;
      let limit = params.limit;
      let loaded;
      if (typeof around === "string" && around) {
        loaded = isUuid(around)
          ? await loadMessagesAround(db, conversationId, around, viewer.id)
          : null;
        if (!loaded) {
          return reply.code(404).send({ error: "message_not_found" });
        }
        page = 1;
        limit = loaded.items.length;
      } else if (typeof before === "string" && before) {
        loaded = isUuid(before)
          ? await loadMessagesBefore(db, conversationId, before, params.limit, viewer.id)
          : null;
        if (!loaded) {
          return reply.code(404).send({ error: "message_not_found" });
        }
        page = 1;
      } else {
        loaded = await loadMessagesPage(
          db,
          conversationId,
          params.offset,
          params.limit,
          viewer.id,
        );
      }
      const { items, total, hasOlder, hasNewer } = loaded;
      await openRequestsOf(viewer.id);
      const other = await loadOtherParticipant(db, conversationId, viewer.id);
      const blocks = other
        ? await loadBlockState(db, viewer.id, other.id)
        : { blockedByMe: false, blockedByOther: false };
      const states = await loadRequestStates(db, conversationId);
      const mine = states.get(viewer.id) ?? "accepted";
      const theirs = (other && states.get(other.id)) ?? "accepted";
      // Someone who has not accepted a request never shows that they read it.
      const peerRead = other && theirs === "accepted"
        ? (await loadParticipantForUser(db, conversationId, other.id))?.lastReadAt
        : null;
      const requestInfo = await loadThreadRequestFields(
        db,
        { conversationId, viewerId: viewer.id, otherId: other?.id ?? "", mine, theirs },
        !canSendWith(blocks),
        other?.contactPolicy ?? "everyone",
      );

      return {
        items,
        pagination: {
          page,
          limit,
          total,
        },
        hasOlder,
        hasNewer,
        blockedByMe: blocks.blockedByMe,
        ...requestInfo,
        ...(peerRead ? { peerLastReadAt: peerRead.toISOString() } : {}),
      };
    },
  );

  app.post(
    "/conversations/:id/messages",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<CreateMessageResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const { id: conversationId } = request.params as { id: string };

      const jwtUser = getJwtUser(request);
      const sender = await loadUserFromJwtSub(db, jwtUser.sub);
      if (!sender) {
        return reply.code(404).send({ error: "user_not_found" });
      }

      if (!isUuid(conversationId)) {
        return reply.code(404).send({ error: "conversation_not_found" });
      }
      const allowed = await isConversationParticipant(
        db,
        conversationId,
        sender.id,
      );
      if (!allowed) {
        return reply.code(403).send({ error: "forbidden" });
      }

      // #241: nobody sends while a block holds in either direction.
      const other = await loadOtherParticipant(db, conversationId, sender.id);
      if (other && !canSendWith(await loadBlockState(db, sender.id, other.id))) {
        return reply.code(403).send({ error: "blocked" });
      }

      const states = await loadRequestStates(db, conversationId);
      const answersRequest = (states.get(sender.id) ?? "accepted") !== "accepted";
      let asRequest = other !== null && (states.get(other.id) ?? "accepted") !== "accepted";
      if (
        asRequest &&
        other &&
        states.get(other.id) === "pending" &&
        (await recipientActedFirst(db, { recipientId: other.id, senderId: sender.id }))
      ) {
        await setRequestState(db, conversationId, other.id, "accepted", ["pending"]);
        asRequest = false;
      }

      const contentType = request.headers["content-type"];
      let message;

      // #241 lot 2: a reply must quote a live message of this conversation.
      async function replyTargetError(replyToMessageId: string | undefined) {
        if (!replyToMessageId) return null;
        const target = await findMessageInConversation(db!, conversationId, replyToMessageId);
        if (!target) return { code: 400, error: "invalid_reply_to" } as const;
        if (target.deletedAt) return { code: 409, error: "message_deleted" } as const;
        return null;
      }

      if (isMultipartMessageRequest(contentType)) {
        if (asRequest) {
          return reply.code(400).send({ error: "request_text_only" });
        }
        const parsed = await parseMessageMediaMultipart(request);
        if (!parsed.ok) {
          return reply.code(400).send({ error: parsed.error });
        }
        const replyError = await replyTargetError(parsed.data.replyToMessageId);
        if (replyError) {
          return reply.code(replyError.code).send({ error: replyError.error });
        }
        message = await createMediaMessage(
          db,
          conversationId,
          sender.id,
          parsed.data,
        );
      } else {
        const parsed = createMessageBodySchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.code(400).send({ error: "invalid_body" });
        }
        const replyError = await replyTargetError(parsed.data.replyToMessageId);
        if (replyError) {
          return reply.code(replyError.code).send({ error: replyError.error });
        }
        const text = {
          kind: "text" as const,
          body: parsed.data.body,
          replyToMessageId: parsed.data.replyToMessageId,
        };
        if (asRequest && other) {
          if (text.body.trim().length > MESSAGE_REQUEST_MAX_LENGTH) {
            return reply.code(400).send({ error: "request_too_long" });
          }
          const contactAllowed = await canContactFirst(db, other, sender.id);
          const sent = await db.transaction(async (tx) => {
            const claim = await claimMessageRequest(tx, {
              conversationId,
              senderId: sender.id,
              recipientId: other.id,
              contactAllowed,
            });
            if (claim !== "ordinary" && claim !== "request") return claim;
            return insertMessage(tx, conversationId, sender.id, text);
          });
          if (sent === "request_pending" || sent === "contact_not_allowed") {
            return reply.code(403).send({ error: sent });
          }
          if (sent === "rate_limited") {
            return reply.code(429).send({ error: "rate_limited" });
          }
          message = sent;
        } else {
          message = await insertMessage(db, conversationId, sender.id, text);
        }
      }

      // Answering a request accepts it.
      if (answersRequest) await acceptRequest(conversationId, sender.id);
      await markConversationReadForUser(db, conversationId, sender.id);
      broadcastChatMessage(conversationId, message);
      await broadcastRead(conversationId, sender.id);
      await notifyInboxes(conversationId, sender.id);
      // #241 lot 3: web push to the other participant (never blocks the reply).
      void notifyChatActivity(db, {
        conversationId,
        senderId: sender.id,
        senderName: displayNameFromUser(sender),
        activity: "message",
        messageKind: message.kind,
      }); // Never throws; logs its outcome.

      return reply.code(201).send({ item: message });
    },
  );

  /**
   * #241: the author deletes a message. It stays in place as "Message deleted"
   * for both participants; its text, media object and annotations go.
   */
  app.delete(
    "/conversations/:id/messages/:messageId",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<DeleteMessageResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const { id: conversationId, messageId } = request.params as {
        id: string;
        messageId: string;
      };
      const viewer = await loadUserFromJwtSub(db, getJwtUser(request).sub);
      if (!viewer) {
        return reply.code(404).send({ error: "user_not_found" });
      }
      if (!isUuid(conversationId) || !isUuid(messageId)) {
        return reply.code(404).send({ error: "message_not_found" });
      }
      if (!(await isConversationParticipant(db, conversationId, viewer.id))) {
        return reply.code(403).send({ error: "forbidden" });
      }
      const row = await findMessageInConversation(db, conversationId, messageId);
      if (!row) {
        return reply.code(404).send({ error: "message_not_found" });
      }
      if (row.userId !== viewer.id) {
        return reply.code(403).send({ error: "not_author" });
      }
      if (row.deletedAt) {
        return reply.code(409).send({ error: "message_deleted" });
      }

      let result;
      try {
        result = await deleteMessage(db, row);
      } catch (error) {
        // A concurrent delete won the race.
        if (error instanceof Error && error.message === "message_already_deleted") {
          return reply.code(409).send({ error: "message_deleted" });
        }
        throw error;
      }
      await removeMessageMedia(db, result.attachmentKey, request.log);

      broadcastChatEvent(conversationId, {
        type: "message.deleted",
        conversationId,
        messageId,
        deletedAt: result.message.deletedAt!,
      });
      await notifyInboxes(conversationId, viewer.id);
      return { item: result.message };
    },
  );

  /** The last message changed: both participants' inboxes refetch. */
  async function notifyInboxes(conversationId: string, userId: string) {
    const other = await loadOtherParticipant(db!, conversationId, userId);
    broadcastInboxChanged(other ? [userId, other.id] : [userId], conversationId);
  }

  /** Opens the requests whose recipient has dealt with the sender since, and tells both. */
  async function openRequestsOf(viewerId: string) {
    for (const opened of await openActedRequests(db!, viewerId)) {
      broadcastRequestAccepted(opened.conversationId, [opened.recipientId, opened.senderId]);
    }
  }

  function broadcastRequestAccepted(conversationId: string, userIds: string[]) {
    broadcastChatEvent(conversationId, { type: "conversation.request_accepted", conversationId });
    broadcastInboxChanged(userIds, conversationId);
  }

  /** False when there was nothing to accept. */
  async function acceptRequest(conversationId: string, recipientId: string): Promise<boolean> {
    const accepted = await setRequestState(db!, conversationId, recipientId, "accepted", [
      "pending",
      "ignored",
    ]);
    if (accepted) {
      const other = await loadOtherParticipant(db!, conversationId, recipientId);
      broadcastRequestAccepted(conversationId, other ? [recipientId, other.id] : [recipientId]);
    }
    return accepted;
  }

  /**
   * Pushes `conversation.read` for `userId` with their stored read marker, unless
   * they have a request to answer: the sender must not learn that it was opened.
   */
  async function broadcastRead(conversationId: string, userId: string) {
    const participant = await loadParticipantForUser(db!, conversationId, userId);
    if (!participant?.lastReadAt || participant.requestState !== "accepted") return;
    broadcastChatEvent(conversationId, {
      type: "conversation.read",
      conversationId,
      userId,
      lastReadAt: participant.lastReadAt.toISOString(),
    });
  }

  /** Message guard for lot 2 routes: participant, message in the conversation, not deleted. */
  async function liveMessageFor(
    request: FastifyRequest,
    reply: FastifyReply,
  ) {
    const { id: conversationId, messageId } = request.params as {
      id: string;
      messageId: string;
    };
    const viewer = await loadUserFromJwtSub(db!, getJwtUser(request).sub);
    if (!viewer) {
      await reply.code(404).send({ error: "user_not_found" });
      return null;
    }
    if (!isUuid(conversationId) || !isUuid(messageId)) {
      await reply.code(404).send({ error: "message_not_found" });
      return null;
    }
    if (!(await isConversationParticipant(db!, conversationId, viewer.id))) {
      await reply.code(403).send({ error: "forbidden" });
      return null;
    }
    const row = await findMessageInConversation(db!, conversationId, messageId);
    if (!row) {
      await reply.code(404).send({ error: "message_not_found" });
      return null;
    }
    if (row.deletedAt) {
      await reply.code(409).send({ error: "message_deleted" });
      return null;
    }
    const other = await loadOtherParticipant(db!, conversationId, viewer.id);
    if (other && !canSendWith(await loadBlockState(db!, viewer.id, other.id))) {
      await reply.code(403).send({ error: "blocked" });
      return null;
    }
    // A request is one message, as it was sent, until it is accepted.
    if (!(await isOpenForBoth(db!, conversationId))) {
      await reply.code(403).send({ error: "request_pending" });
      return null;
    }
    return { viewer, row, conversationId };
  }

  /** #241 lot 2: the author edits a text message ("edited" mark). */
  app.patch(
    "/conversations/:id/messages/:messageId",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<UpdateMessageResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const found = await liveMessageFor(request, reply);
      if (!found) return;
      const { viewer, row, conversationId } = found;
      if (row.userId !== viewer.id) {
        return reply.code(403).send({ error: "not_author" });
      }
      if (row.messageKind !== "text") {
        return reply.code(400).send({ error: "not_a_text_message" });
      }
      const parsed = updateMessageBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      const updated = await editTextMessage(db, row.id, parsed.data.body);
      const item = await rowToChatMessage(updated, viewer);
      await enrichChatMessages(db, [item], [updated], viewer.id);
      // Reactions carry the editor's `mine`: the socket event leaves them out.
      const forSocket = { ...item };
      delete forSocket.reactions;
      broadcastChatEvent(conversationId, {
        type: "message.updated",
        conversationId,
        item: forSocket,
      });
      await notifyInboxes(conversationId, viewer.id);
      return { item };
    },
  );

  /** #241 lot 2: add (`PUT`) or remove (`DELETE`) one of the six reactions. */
  for (const method of ["PUT", "DELETE"] as const) {
    app.route({
      method,
      url: "/conversations/:id/messages/:messageId/reactions/:emoji",
      preHandler: [app.authenticate],
      handler: async (request, reply): Promise<MessageReactionsResponse | void> => {
        if (!db) {
          return reply.code(503).send({ error: "database_unavailable" });
        }
        const { emoji } = request.params as { emoji: string };
        if (!isReactionEmoji(emoji)) {
          return reply.code(400).send({ error: "invalid_emoji" });
        }
        const found = await liveMessageFor(request, reply);
        if (!found) return;
        const { viewer, row, conversationId } = found;
        const added = method === "PUT";
        const changed = await setReaction(db, row.id, viewer.id, emoji, added);
        const reactions = (await loadReactions(db, [row.id], viewer.id)).get(row.id) ?? [];
        if (changed) {
          broadcastChatEvent(conversationId, {
            type: "message.reactions",
            conversationId,
            messageId: row.id,
            userId: viewer.id,
            emoji,
            added,
            counts: reactions.map(({ emoji: e, count }) => ({ emoji: e, count })),
          });
        }
        return { reactions };
      },
    });
  }

  app.get(
    "/conversations/:id/ws-token",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<ConversationWsTokenResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const { id: conversationId } = request.params as { id: string };
      const jwtUser = getJwtUser(request);
      const viewer = await loadUserFromJwtSub(db, jwtUser.sub);
      if (!viewer) {
        return reply.code(404).send({ error: "user_not_found" });
      }

      if (!isUuid(conversationId)) {
        return reply.code(404).send({ error: "conversation_not_found" });
      }
      const allowed = await isConversationParticipant(
        db,
        conversationId,
        viewer.id,
      );
      if (!allowed) {
        return reply.code(403).send({ error: "forbidden" });
      }

      const token = app.jwt.sign(
        { sub: jwtUser.sub, role: jwtUser.role },
        { expiresIn: "60s" },
      );

      return { token, expiresIn: 60 };
    },
  );

  /** Token for `GET /me/ws` (inbox channel). */
  app.get(
    "/me/ws-token",
    { preHandler: [app.authenticate] },
    async (request): Promise<ConversationWsTokenResponse> => {
      const { sub, role } = getJwtUser(request);
      return { token: app.jwt.sign({ sub, role }, { expiresIn: "60s" }), expiresIn: 60 };
    },
  );

  /** connections.md, slice 1: the recipient accepts a message request, or sets it aside. */
  app.patch(
    "/conversations/:id/request",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<UpdateConversationRequestResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const { id: conversationId } = request.params as { id: string };
      const viewer = await loadUserFromJwtSub(db, getJwtUser(request).sub);
      if (!viewer) {
        return reply.code(404).send({ error: "user_not_found" });
      }
      if (!isUuid(conversationId)) {
        return reply.code(404).send({ error: "conversation_not_found" });
      }
      if (!(await isConversationParticipant(db, conversationId, viewer.id))) {
        return reply.code(403).send({ error: "forbidden" });
      }
      const parsed = updateConversationRequestBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }

      if (parsed.data.status === "ignored") {
        if (!(await setRequestState(db, conversationId, viewer.id, "ignored", ["pending"]))) {
          return reply.code(409).send({ error: "request_not_pending" });
        }
        // The sender is not told.
        broadcastInboxChanged([viewer.id], conversationId);
        return { requestState: "ignored" };
      }

      const other = await loadOtherParticipant(db, conversationId, viewer.id);
      if (other && !canSendWith(await loadBlockState(db, viewer.id, other.id))) {
        return reply.code(403).send({ error: "blocked" });
      }
      if (!(await acceptRequest(conversationId, viewer.id))) {
        return reply.code(409).send({ error: "request_not_pending" });
      }
      return { requestState: "accepted" };
    },
  );

  app.patch(
    "/conversations/:id/read",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<MarkConversationReadResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const { id: conversationId } = request.params as { id: string };
      const jwtUser = getJwtUser(request);
      const viewer = await loadUserFromJwtSub(db, jwtUser.sub);
      if (!viewer) {
        return reply.code(404).send({ error: "user_not_found" });
      }

      if (!isUuid(conversationId)) {
        return reply.code(404).send({ error: "conversation_not_found" });
      }
      const allowed = await isConversationParticipant(
        db,
        conversationId,
        viewer.id,
      );
      if (!allowed) {
        return reply.code(403).send({ error: "forbidden" });
      }

      await markConversationReadForUser(db, conversationId, viewer.id);
      const participant = await loadParticipantForUser(
        db,
        conversationId,
        viewer.id,
      );
      // #241 lot 2: the other participant shows "Seen".
      await broadcastRead(conversationId, viewer.id);
      // Only the viewer's own unread count moved.
      broadcastInboxChanged([viewer.id], conversationId);

      return {
        ok: true as const,
        lastReadAt:
          participant?.lastReadAt?.toISOString() ?? new Date().toISOString(),
      };
    },
  );
}
