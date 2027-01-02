import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const userRoleEnum = pgEnum("user_role", [
  "student",
  "mentor",
  "admin",
]);

export const helpRequestStatusEnum = pgEnum("help_request_status", [
  "open",
  "resolved",
]);

/** Who can contact a member first (connections.md, slice 2). */
export const contactPolicyEnum = pgEnum("contact_policy", [
  "everyone",
  "shared_context",
  "nobody",
]);

/** Who sees a member's crew (connections.md, slice 4). */
export const connectionsVisibilityEnum = pgEnum("connections_visibility", [
  "only_me",
  "connections",
]);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  /**
   * When the member proved that the address is theirs. Null for an address typed
   * at sign-up: it must never give access to the account (ADR 0007).
   */
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  passwordHash: text("password_hash"),
  role: userRoleEnum("role").notNull(),
  fullName: text("full_name"),
  headline: text("headline"),
  bio: text("bio"),
  avatarUrl: text("avatar_url"),
  educationLevel: text("education_level"),
  cguAcceptedAt: timestamp("cgu_accepted_at", { withTimezone: true }),
  notifyOnComment: boolean("notify_on_comment").notNull().default(true),
  notifyOnMessage: boolean("notify_on_message").notNull().default(true),
  /** Push notifications about missions (missions.md, slice 6). */
  notifyOnMission: boolean("notify_on_mission").notNull().default(true),
  /** When they last opened `/missions`: what is newer can be "New" (missions.md, slice 8). */
  missionAlertsSeenAt: timestamp("mission_alerts_seen_at", { withTimezone: true }),
  contactPolicy: contactPolicyEnum("contact_policy").notNull().default("everyone"),
  connectionsVisibility: connectionsVisibilityEnum("connections_visibility")
    .notNull()
    .default("only_me"),
  /**
   * Whether other members find them, by name or skill (member-search.md). Null: never
   * asked, and not found.
   */
  searchable: boolean("searchable"),
  /** Tags domaine / stack pour filtrage réponses mentor (MOC étape 8). */
  certificationTags: text("certification_tags").array().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const oauthAccounts = pgTable(
  "oauth_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    email: text("email"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("oauth_accounts_provider_account_unique").on(
      table.provider,
      table.providerAccountId,
    ),
  ],
);

export const subjects = pgTable("subjects", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  icon: text("icon").notNull().default("book"),
  accentColor: text("accent_color").notNull().default("#6366f1"),
  description: text("description"),
  postsCount: integer("posts_count").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const mentorSubjects = pgTable(
  "mentor_subjects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    subjectId: uuid("subject_id")
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("mentor_subjects_user_subject_unique").on(
      table.userId,
      table.subjectId,
    ),
  ],
);

export const helpRequests = pgTable("help_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  authorId: text("author_id").notNull(),
  tags: text("tags").array().notNull().default([]),
  codeSnippet: text("code_snippet"),
  codeLanguage: text("code_language").default("plaintext"),
  urgent: boolean("urgent").notNull().default(false),
  status: helpRequestStatusEnum("status").notNull().default("open"),
  mentorHelpRequested: boolean("mentor_help_requested").notNull().default(false),
  subjectId: uuid("subject_id").references(() => subjects.id, {
    onDelete: "set null",
  }),
  educationLevel: text("education_level"),
  aiSummary: text("ai_summary"),
  likesCount: integer("likes_count").notNull().default(0),
  responsesCount: integer("responses_count").notNull().default(0),
  bookmarksCount: integer("bookmarks_count").notNull().default(0),
  flaggedForModeration: boolean("flagged_for_moderation").notNull().default(false),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  /** Set when the Intuition outbox stub has acknowledged this request. Nothing is published on-chain. */
  intuitionStubAckedAt: timestamp("intuition_stub_acked_at", {
    withTimezone: true,
  }),
  /** The author's project this request is for (projects.md, slice 8). Set at creation. */
  projectId: uuid("project_id").references((): AnyPgColumn => projects.id, {
    onDelete: "set null",
  }),
  /** The reply that the author says helped (help-requests.md). Resolved requests only. */
  helpfulResponseId: uuid("helpful_response_id").references(
    (): AnyPgColumn => responses.id,
    { onDelete: "set null" },
  ),
}, (table) => [
  index("help_requests_helpful_response_idx")
    .on(table.helpfulResponseId)
    .where(sql`${table.helpfulResponseId} IS NOT NULL`),
  index("help_requests_project_created_idx")
    .on(table.projectId, table.createdAt)
    .where(sql`${table.projectId} is not null`),
]);

export const outboxEvents = pgTable(
  "outbox_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventType: text("event_type").notNull(),
    aggregateId: uuid("aggregate_id").notNull(),
    payload: jsonb("payload").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("outbox_events_type_aggregate_unique").on(
      table.eventType,
      table.aggregateId,
    ),
  ],
);

export const responses = pgTable("responses", {
  id: uuid("id").primaryKey().defaultRandom(),
  helpRequestId: uuid("help_request_id")
    .notNull()
    .references(() => helpRequests.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  authorId: text("author_id").notNull(),
  codeSnippet: text("code_snippet"),
  codeLanguage: text("code_language"),
  flaggedForModeration: boolean("flagged_for_moderation").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const denylistPatterns = pgTable("denylist_patterns", {
  id: uuid("id").primaryKey().defaultRandom(),
  label: text("label").notNull(),
  pattern: text("pattern").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const likes = pgTable(
  "likes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    helpRequestId: uuid("help_request_id")
      .notNull()
      .references(() => helpRequests.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("likes_user_help_request_unique").on(
      table.userId,
      table.helpRequestId,
    ),
  ],
);

export const bookmarks = pgTable(
  "bookmarks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    helpRequestId: uuid("help_request_id")
      .notNull()
      .references(() => helpRequests.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("bookmarks_user_help_request_unique").on(
      table.userId,
      table.helpRequestId,
    ),
  ],
);

export const resourceStatusEnum = pgEnum("resource_status", [
  "pending",
  "published",
  "rejected",
]);

export const messageKindEnum = pgEnum("message_kind", [
  "text",
  "audio",
  "video",
  "image",
  "file",
]);

export const attachmentSourceEnum = pgEnum("attachment_source", [
  "camera",
  "screen",
  "microphone",
  "upload",
]);

export const subjectRequestStatusEnum = pgEnum("subject_request_status", [
  "pending",
  "approved",
  "rejected",
]);

export const resources = pgTable("resources", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  subjectId: uuid("subject_id").references(() => subjects.id, {
    onDelete: "set null",
  }),
  status: resourceStatusEnum("status").notNull().default("pending"),
  /**
   * On-chain terms (ADR 0011 §2b, #216), created by the operator once the
   * resource is published: `(resource) hasTag (useful)` that members vote on,
   * and `(resource) authoredBy (author)`.
   */
  claimTripleId: text("claim_triple_id"),
  authorshipTripleId: text("authorship_triple_id"),
  /** Transaction that created the authorship triple; absent if it already existed. */
  termsTxHash: text("terms_tx_hash"),
  termsPublishedAt: timestamp("terms_published_at", { withTimezone: true }),
  publishAttempts: integer("publish_attempts").notNull().default(0),
  publishError: text("publish_error"),
  nextPublishAt: timestamp("next_publish_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const resourceTags = pgTable(
  "resource_tags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    resourceId: uuid("resource_id")
      .notNull()
      .references(() => resources.id, { onDelete: "cascade" }),
    tag: text("tag").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("resource_tags_resource_tag_unique").on(
      table.resourceId,
      table.tag,
    ),
  ],
);

export const subjectRequests = pgTable("subject_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  status: subjectRequestStatusEnum("status").notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    topic: text("topic"),
    directKey: text("direct_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("conversations_direct_key_unique").on(table.directKey),
  ],
);

/** What a participant did with the conversation (connections.md, slice 1). */
export const conversationRequestStateEnum = pgEnum("conversation_request_state", [
  "accepted",
  "pending",
  "ignored",
]);

export const conversationParticipants = pgTable(
  "conversation_participants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lastReadAt: timestamp("last_read_at", { withTimezone: true }),
    /** `pending` or `ignored`: the other person wrote first, to someone who had not dealt with them. */
    requestState: conversationRequestStateEnum("request_state").notNull().default("accepted"),
    /** When a message last arrived as a request. Start of the sender's daily limit. */
    requestedAt: timestamp("requested_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("conversation_participants_conversation_user_unique").on(
      table.conversationId,
      table.userId,
    ),
    index("conversation_participants_pending_idx")
      .on(table.userId)
      .where(sql`${table.requestState} = 'pending'`),
  ],
);

export const messages = pgTable("messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  conversationId: uuid("conversation_id")
    .notNull()
    .references(() => conversations.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  messageKind: messageKindEnum("message_kind").notNull().default("text"),
  body: text("body"),
  attachmentKey: text("attachment_key"),
  attachmentMime: text("attachment_mime"),
  attachmentSizeBytes: integer("attachment_size_bytes"),
  attachmentDurationMs: integer("attachment_duration_ms"),
  attachmentSource: attachmentSourceEnum("attachment_source"),
  /** #241 lot 3: original name of an uploaded image or PDF. */
  attachmentName: text("attachment_name"),
  /** #241: set when the author deletes the message; body and attachment are cleared. */
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  /** #241 lot 2: last edit of a text message by its author. */
  editedAt: timestamp("edited_at", { withTimezone: true }),
  /** #241 lot 2: the message this one replies to, in the same conversation. */
  replyToMessageId: uuid("reply_to_message_id").references(
    (): AnyPgColumn => messages.id,
    { onDelete: "set null" },
  ),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * #197: a question pinned to a moment of a video message, optionally on a
 * rectangle of the frame (relative coordinates, 0..1). Soft delete keeps replies.
 */
export const messageAnnotations = pgTable(
  "message_annotations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    atMs: integer("at_ms").notNull(),
    rectX: doublePrecision("rect_x"),
    rectY: doublePrecision("rect_y"),
    rectW: doublePrecision("rect_w"),
    rectH: doublePrecision("rect_h"),
    body: text("body").notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedBy: uuid("resolved_by").references(() => users.id, {
      onDelete: "set null",
    }),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("message_annotations_message_at_idx").on(table.messageId, table.atMs),
    check("message_annotations_at_ms_non_negative", sql`${table.atMs} >= 0`),
    check(
      "message_annotations_rect_valid",
      sql`(${table.rectX} IS NULL AND ${table.rectY} IS NULL AND ${table.rectW} IS NULL AND ${table.rectH} IS NULL)
        OR (${table.rectX} >= 0 AND ${table.rectY} >= 0 AND ${table.rectW} > 0 AND ${table.rectH} > 0
          AND ${table.rectX} + ${table.rectW} <= 1 AND ${table.rectY} + ${table.rectH} <= 1)`,
    ),
  ],
);

export const messageAnnotationReplies = pgTable(
  "message_annotation_replies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    annotationId: uuid("annotation_id")
      .notNull()
      .references(() => messageAnnotations.id, { onDelete: "cascade" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("message_annotation_replies_annotation_created_idx").on(
      table.annotationId,
      table.createdAt,
    ),
  ],
);

/** Per user and video message: annotations and replies after `last_read_at` are unread. */
export const messageAnnotationReads = pgTable(
  "message_annotation_reads",
  {
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lastReadAt: timestamp("last_read_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("message_annotation_reads_message_user_unique").on(
      table.messageId,
      table.userId,
    ),
  ],
);

export const chatReportReasonEnum = pgEnum("chat_report_reason", [
  "spam",
  "harassment",
  "inappropriate",
  "other",
]);

/** A message or a person in a conversation, or a connection request (connections.md, slice 3). */
export const chatReportSourceEnum = pgEnum("chat_report_source", [
  "message",
  "connection_request",
]);

export const chatReportStatusEnum = pgEnum("chat_report_status", [
  "open",
  "resolved",
  "dismissed",
]);

/**
 * #241: a participant reports a message, or the other person. The snapshot
 * keeps what the message said when reported; while the report is open its
 * media object is kept even if the author deletes the message.
 */
export const chatReports = pgTable(
  "chat_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reporterId: uuid("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reportedUserId: uuid("reported_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    source: chatReportSourceEnum("source").notNull().default("message"),
    /** Null for a connection request. */
    conversationId: uuid("conversation_id").references(() => conversations.id, {
      onDelete: "cascade",
    }),
    messageId: uuid("message_id").references(() => messages.id, {
      onDelete: "set null",
    }),
    snapshotKind: messageKindEnum("snapshot_kind"),
    snapshotBody: text("snapshot_body"),
    snapshotAttachmentKey: text("snapshot_attachment_key"),
    snapshotAttachmentMime: text("snapshot_attachment_mime"),
    snapshotCreatedAt: timestamp("snapshot_created_at", { withTimezone: true }),
    reason: chatReportReasonEnum("reason").notNull(),
    details: text("details"),
    status: chatReportStatusEnum("status").notNull().default("open"),
    handledBy: uuid("handled_by").references(() => users.id, {
      onDelete: "set null",
    }),
    handledAt: timestamp("handled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("chat_reports_status_created_idx").on(table.status, table.createdAt),
    check("chat_reports_not_self", sql`${table.reporterId} <> ${table.reportedUserId}`),
    check(
      "chat_reports_conversation_required",
      sql`${table.source} <> 'message' OR ${table.conversationId} IS NOT NULL`,
    ),
  ],
);

/** #241 lot 2: one row per person and emoji on a message (fixed set of six). */
export const messageReactions = pgTable(
  "message_reactions",
  {
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    emoji: text("emoji").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      name: "message_reactions_pkey",
      columns: [table.messageId, table.userId, table.emoji],
    }),
  ],
);

/** #241 lot 3: a browser's web push subscription (one per endpoint). */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("push_subscriptions_endpoint_unique").on(table.endpoint),
    index("push_subscriptions_user_idx").on(table.userId),
  ],
);

/** #241: nobody can send in a conversation between two people while a block holds. */
export const memberConnectionStatusEnum = pgEnum("member_connection_status", [
  "pending",
  "ignored",
  "accepted",
  "cancelled",
  "removed",
]);

/**
 * Two members in each other's crew, or a request between them (connections.md,
 * slice 3). One row per pair: both swap places when the other one asks.
 */
export const memberConnections = pgTable(
  "member_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** `directKeyFor`, as for a direct conversation. */
    pairKey: text("pair_key").notNull(),
    requesterId: uuid("requester_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    recipientId: uuid("recipient_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: memberConnectionStatusEnum("status").notNull().default("pending"),
    /** Erased once the request is accepted (it becomes a message), cancelled or expired. */
    note: text("note"),
    /** Requests in a row from this requester without an acceptance. */
    unansweredCount: integer("unanswered_count").notNull().default(1),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    respondedAt: timestamp("responded_at", { withTimezone: true }),
    /** When the requester saw that they were accepted. */
    requesterSeenAt: timestamp("requester_seen_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("member_connections_pair_unique").on(table.pairKey),
    index("member_connections_recipient_idx").on(
      table.recipientId,
      table.status,
      table.requestedAt,
    ),
    index("member_connections_requester_idx").on(
      table.requesterId,
      table.status,
      table.requestedAt,
    ),
    check("member_connections_not_self", sql`${table.requesterId} <> ${table.recipientId}`),
    check(
      "member_connections_note_length",
      sql`${table.note} IS NULL OR char_length(${table.note}) <= 200`,
    ),
  ],
);

export const userBlocks = pgTable(
  "user_blocks",
  {
    blockerId: uuid("blocker_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    blockedId: uuid("blocked_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ name: "user_blocks_pkey", columns: [table.blockerId, table.blockedId] }),
    index("user_blocks_blocked_idx").on(table.blockedId),
    check("user_blocks_not_self", sql`${table.blockerId} <> ${table.blockedId}`),
  ],
);

export const webauthnCredentials = pgTable(
  "webauthn_credentials",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    credentialId: text("credential_id").notNull().unique(),
    publicKey: text("public_key").notNull(),
    counter: bigint("counter", { mode: "number" }).notNull().default(0),
    transports: text("transports").array(),
    deviceType: text("device_type"),
    backedUp: boolean("backed_up").notNull().default(false),
    aaguid: text("aaguid"),
    webauthnUserId: text("webauthn_user_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  },
  (table) => [
    // Several passkeys per member (ADR 0011 §6).
    index("webauthn_credentials_user_id_idx").on(table.userId),
  ],
);

/**
 * One ERC-4337 account per member and per environment (ADR 0011 §1). The
 * address is counterfactual: computed from the owner passkey, deployed by the
 * member's first operation. When the owner passkey is deleted the account is
 * orphaned (`owner_credential_id` null) and the next P-256 passkey gets a new
 * account; the old link stays on-chain (§6).
 */
export const memberAccounts = pgTable(
  "member_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    address: text("address").notNull().unique(),
    ownerCredentialId: uuid("owner_credential_id").references(
      () => webauthnCredentials.id,
      { onDelete: "set null" },
    ),
    factoryVersion: text("factory_version").notNull(),
    deployedAt: timestamp("deployed_at", { withTimezone: true }),
    /** `(person) linkedAccount (account)` (ADR 0011 §2a). */
    linkTripleId: text("link_triple_id"),
    linkTxHash: text("link_tx_hash"),
    linkedAt: timestamp("linked_at", { withTimezone: true }),
    publishAttempts: integer("publish_attempts").notNull().default(0),
    publishError: text("publish_error"),
    nextPublishAt: timestamp("next_publish_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("member_accounts_user_id_idx").on(table.userId)],
);

/** TRUST sent by the operator to a member account (ADR 0011 §4). */
export const memberAccountTopUps = pgTable(
  "member_account_top_ups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => memberAccounts.id, { onDelete: "cascade" }),
    amountWei: numeric("amount_wei", { precision: 78, scale: 0 }).notNull(),
    txHash: text("tx_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("member_account_top_ups_account_id_idx").on(table.accountId)],
);

/**
 * One user operation built for a member account (ADR 0011 §3): the API
 * prepares it, the member's passkey signs its hash, the API sends it to the
 * bundler and the outbox poller writes the receipt.
 *
 * `prepared` → `submitting` → `submitted` → `confirmed` | `failed`.
 * A prepared operation that is replaced or never signed ends `superseded`.
 */
export const memberUserOperations = pgTable(
  "member_user_operations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => memberAccounts.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("prepared"),
    /** The unsigned operation, bigints as decimal strings. */
    userOp: jsonb("user_op").notNull(),
    userOpHash: text("user_op_hash").notNull().unique(),
    /** `member_attestations` ids the operation carries, in call order. */
    attestationIds: uuid("attestation_ids").array().notNull(),
    /** End of the paymaster sponsorship window. */
    validUntil: timestamp("valid_until", { withTimezone: true }).notNull(),
    /** The account that signed (sender), and the passkey that signed for it. */
    signerAddress: text("signer_address"),
    signerCredentialId: uuid("signer_credential_id").references(
      () => webauthnCredentials.id,
      { onDelete: "set null" },
    ),
    signedAt: timestamp("signed_at", { withTimezone: true }),
    txHash: text("tx_hash"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    error: text("error"),
    /** `attest` (rows), or `revoke_session_key` (uninstalls a device's permission, #214). */
    purpose: text("purpose").notNull().default("attest"),
    /** Signed by this device's session key instead of the passkey (ADR 0011 §3a). */
    sessionKeyId: uuid("session_key_id").references(() => memberSessionKeys.id, {
      onDelete: "set null",
    }),
    /** Enable mode: this operation installs the session key on the account. */
    enablesSessionKey: boolean("enables_session_key").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("member_user_operations_account_status_idx").on(table.accountId, table.status),
    check(
      "member_user_operations_purpose",
      sql`${table.purpose} in ('attest', 'revoke_session_key')`,
    ),
    index("member_user_operations_status_idx").on(table.status),
    check(
      "member_user_operations_status",
      sql`${table.status} in ('prepared', 'submitting', 'submitted', 'confirmed', 'failed', 'superseded')`,
    ),
  ],
);

/**
 * A device session key (ADR 0011 §3a, #214): a secp256k1 key generated in the
 * browser and kept there, installed on the member's account as a Kernel
 * permission limited by on-chain policies. The API stores its address and
 * limits, never the private key.
 *
 * `pending_approval` → (passkey prompt) `approved` → (first operation, enable
 * mode) `active` → (device removed) `revoking` → `revoked`.
 */
export const memberSessionKeys = pgTable(
  "member_session_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => memberAccounts.id, { onDelete: "cascade" }),
    /** Address of the browser's key. */
    signerAddress: text("signer_address").notNull(),
    permissionId: text("permission_id").notNull(),
    depositCapWei: numeric("deposit_cap_wei", { precision: 78, scale: 0 }).notNull(),
    validUntil: timestamp("valid_until", { withTimezone: true }).notNull(),
    quota: integer("quota").notNull(),
    /** Operations sent with this key (the on-chain rate limit counts the same). */
    used: integer("used").notNull().default(0),
    /** `Kernel.currentNonce()` the approval was signed for. */
    kernelNonce: integer("kernel_nonce").notNull(),
    /** EIP-712 `Enable` hash the passkey signs. */
    enableHash: text("enable_hash").notNull(),
    /** The passkey's approval, encoded for the validator. Deleted on revocation. */
    enableSignature: text("enable_signature"),
    status: text("status").notNull().default("pending_approval"),
    /** Device name shown in the list (browser and system). */
    label: text("label"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    installedAt: timestamp("installed_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("member_session_keys_user_status_idx").on(table.userId, table.status),
    uniqueIndex("member_session_keys_account_permission_unique").on(
      table.accountId,
      table.permissionId,
    ),
    check(
      "member_session_keys_status",
      sql`${table.status} in ('pending_approval', 'approved', 'active', 'revoking', 'revoked')`,
    ),
  ],
);

/**
 * One MultiVault action a member must sign (ADR 0011 §2, §3): a deposit when
 * they attest, a redeem when they withdraw. The product row (a +1, a vote)
 * already counts in the app; this row says whether it is signed on-chain.
 *
 * `pending` ("not signed yet") → `submitted` → `confirmed` | `failed`.
 * `cancelled` when the product action is undone before it was signed.
 */
export const memberAttestations = pgTable(
  "member_attestations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /**
     * Account that holds the position. Null for a deposit until it is signed
     * (the member's current account signs it); set on a redeem from the start.
     */
    accountId: uuid("account_id").references(() => memberAccounts.id, {
      onDelete: "cascade",
    }),
    action: text("action").notNull(),
    sourceType: text("source_type").notNull(),
    sourceId: uuid("source_id").notNull(),
    termId: text("term_id").notNull(),
    curveId: integer("curve_id").notNull().default(1),
    /** Deposit value, fixed when the row is created. Null for a redeem. */
    assetsWei: numeric("assets_wei", { precision: 78, scale: 0 }),
    status: text("status").notNull().default("pending"),
    operationId: uuid("operation_id").references(() => memberUserOperations.id, {
      onDelete: "set null",
    }),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("member_attestations_user_status_idx").on(table.userId, table.status),
    index("member_attestations_source_idx").on(table.sourceType, table.sourceId),
    check("member_attestations_action", sql`${table.action} in ('deposit', 'redeem')`),
    check(
      "member_attestations_status",
      sql`${table.status} in ('pending', 'submitted', 'confirmed', 'failed', 'cancelled')`,
    ),
    check(
      "member_attestations_assets",
      sql`(${table.action} = 'deposit') = (${table.assetsWei} is not null)`,
    ),
  ],
);

export const webauthnChallenges = pgTable("webauthn_challenges", {
  id: uuid("id").primaryKey().defaultRandom(),
  challenge: text("challenge").notNull().unique(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  metadata: jsonb("metadata"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** Skill catalogue for peer +1s (ADR 0009). `label` is frozen once created: it gives the atom bytes. */
export const skills = pgTable("skills", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  label: text("label").notNull(),
  active: boolean("active").notNull().default(true),
  intuitionAtomId: text("intuition_atom_id"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** One row per peer +1 (ADR 0009 §4). On-chain fields stay null until the publisher exists. */
export const certifications = pgTable(
  "certifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    recipientId: uuid("recipient_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    attesterId: uuid("attester_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    skillId: uuid("skill_id")
      .notNull()
      .references(() => skills.id),
    comment: text("comment"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    claimTripleId: text("claim_triple_id"),
    attestationTripleId: text("attestation_triple_id"),
    txHash: text("tx_hash"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    publishError: text("publish_error"),
    publishAttempts: integer("publish_attempts").notNull().default(0),
    /** Earliest time the publisher retries after an error (ADR 0009 §5). */
    nextPublishAt: timestamp("next_publish_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("certifications_recipient_attester_skill_unique").on(
      table.recipientId,
      table.attesterId,
      table.skillId,
    ),
    index("certifications_recipient_revoked_idx").on(
      table.recipientId,
      table.revokedAt,
    ),
    index("certifications_attester_created_idx").on(
      table.attesterId,
      table.createdAt,
    ),
    check(
      "certifications_not_self",
      sql`${table.recipientId} <> ${table.attesterId}`,
    ),
  ],
);

export const resourceVoteReasonEnum = pgEnum("resource_vote_reason", [
  "outdated",
  "incorrect",
  "off_topic",
  "low_quality",
]);

/**
 * One row per member and resource (resource-votes.md, slice 1). Switching the
 * vote updates the row; withdrawing sets `revoked_at`. Postgres only for now.
 */
export const resourceVotes = pgTable(
  "resource_votes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    resourceId: uuid("resource_id")
      .notNull()
      .references(() => resources.id, { onDelete: "cascade" }),
    voterId: uuid("voter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** +1 or -1. */
    value: smallint("value").notNull(),
    reason: resourceVoteReasonEnum("reason"),
    comment: text("comment"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("resource_votes_resource_voter_unique").on(
      table.resourceId,
      table.voterId,
    ),
    index("resource_votes_resource_revoked_idx").on(
      table.resourceId,
      table.revokedAt,
    ),
    index("resource_votes_voter_updated_idx").on(
      table.voterId,
      table.updatedAt,
    ),
    check("resource_votes_value", sql`${table.value} in (1, -1)`),
    check(
      "resource_votes_reason_on_down_only",
      sql`(${table.value} = -1) = (${table.reason} is not null)`,
    ),
  ],
);

/** Mission types (product spec `Docs/product/missions.md`, #193). */
export const missionKindEnum = pgEnum("mission_kind", [
  "personal_project",
  "freelance",
  "hackathon",
]);

export const missionWorkModeEnum = pgEnum("mission_work_mode", ["remote", "on_site", "hybrid"]);

export const missionStatusEnum = pgEnum("mission_status", [
  "open",
  "in_progress",
  "completed",
  "cancelled",
]);

export const missionApplicationStatusEnum = pgEnum(
  "mission_application_status",
  ["pending", "accepted", "rejected", "withdrawn"],
);

/** A mission posted by a mentor (ADR 0010). Only its URL goes on-chain. */
export const missions = pgTable(
  "missions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: missionKindEnum("kind").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    githubRepoUrl: text("github_repo_url"),
    /** Free text, information only. No payment in the app. */
    compensation: text("compensation"),
    /** Where the work happens (slice 9). Empty on missions posted before. */
    workMode: missionWorkModeEnum("work_mode"),
    /** With `on_site` and `hybrid` only. A city, not an address. */
    city: text("city"),
    /** Free text: "About 2 days a week for 3 weeks". */
    workload: text("workload"),
    /** Last day to apply, stored as its midnight in UTC, like `ends_at`. */
    applyBy: timestamp("apply_by", { withTimezone: true }),
    places: integer("places").notNull().default(1),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    status: missionStatusEnum("status").notNull().default("open"),
    /** An admin hid it (slice 2): 404 for everyone but its author and admins. */
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),
    hiddenBy: uuid("hidden_by").references(() => users.id, { onDelete: "set null" }),
    /** When it was completed or cancelled (slice 7). Empty on missions closed before. */
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("missions_status_created_idx").on(table.status, table.createdAt),
    index("missions_author_created_idx").on(table.authorId, table.createdAt),
    check("missions_places_positive", sql`${table.places} >= 1`),
  ],
);

export const missionSkills = pgTable(
  "mission_skills",
  {
    missionId: uuid("mission_id")
      .notNull()
      .references(() => missions.id, { onDelete: "cascade" }),
    skillId: uuid("skill_id")
      .notNull()
      .references(() => skills.id),
  },
  (table) => [
    uniqueIndex("mission_skills_mission_skill_unique").on(
      table.missionId,
      table.skillId,
    ),
    index("mission_skills_skill_idx").on(table.skillId),
  ],
);

export const missionInvitationStatusEnum = pgEnum("mission_invitation_status", [
  "pending",
  "accepted",
  "declined",
  "cancelled",
]);

/** The author invites someone who took part in another of their missions (missions.md, slice 11). */
export const missionInvitations = pgTable(
  "mission_invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    missionId: uuid("mission_id")
      .notNull()
      .references(() => missions.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: missionInvitationStatusEnum("status").notNull().default("pending"),
    /** Start of the author's daily limit. */
    invitedAt: timestamp("invited_at", { withTimezone: true }).notNull().defaultNow(),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("mission_invitations_mission_user_unique").on(table.missionId, table.userId),
    index("mission_invitations_user_status_idx").on(table.userId, table.status),
  ],
);

/** Members who want to hear about new missions with a skill (missions.md, slice 8). */
export const missionSkillAlerts = pgTable(
  "mission_skill_alerts",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    skillId: uuid("skill_id")
      .notNull()
      .references(() => skills.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.skillId] }),
    index("mission_skill_alerts_skill_idx").on(table.skillId),
  ],
);

export const missionApplications = pgTable(
  "mission_applications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    missionId: uuid("mission_id")
      .notNull()
      .references(() => missions.id, { onDelete: "cascade" }),
    applicantId: uuid("applicant_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    message: text("message").notNull(),
    status: missionApplicationStatusEnum("status").notNull().default("pending"),
    deliverableUrl: text("deliverable_url"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    /** When the applicant last read their answers (slice 5). */
    seenAt: timestamp("seen_at", { withTimezone: true }),
    /** An accepted participant withdrew (slice 7). Empty again when they apply again. */
    leftAt: timestamp("left_at", { withTimezone: true }),
    /** When they applied, the last time: `created_at` keeps the first one (slice 10). */
    appliedAt: timestamp("applied_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** The first answer to that application. `decided_at` moves with each change of mind. */
    firstAnsweredAt: timestamp("first_answered_at", { withTimezone: true }),
    /** They accepted an invitation (slice 11): no message, and nothing to answer. */
    joinedByInvitation: boolean("joined_by_invitation").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("mission_applications_mission_applicant_unique").on(
      table.missionId,
      table.applicantId,
    ),
    index("mission_applications_applicant_idx").on(table.applicantId),
  ],
);

/** One row per validated participant (ADR 0010 §1). Same publish columns as `certifications`. */
export const experienceCertifications = pgTable(
  "experience_certifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    missionId: uuid("mission_id")
      .notNull()
      .references(() => missions.id),
    applicationId: uuid("application_id")
      .notNull()
      .unique()
      .references(() => missionApplications.id),
    recipientId: uuid("recipient_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    attesterId: uuid("attester_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    comment: text("comment"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    claimTripleId: text("claim_triple_id"),
    attestationTripleId: text("attestation_triple_id"),
    txHash: text("tx_hash"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    publishError: text("publish_error"),
    publishAttempts: integer("publish_attempts").notNull().default(0),
    nextPublishAt: timestamp("next_publish_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("experience_certifications_mission_recipient_unique").on(
      table.missionId,
      table.recipientId,
    ),
    index("experience_certifications_recipient_revoked_idx").on(
      table.recipientId,
      table.revokedAt,
    ),
    check(
      "experience_certifications_not_self",
      sql`${table.recipientId} <> ${table.attesterId}`,
    ),
  ],
);

// --- Projects (Docs/product/projects.md) ---

/**
 * Work a member shows on their profile, outside of any mission. Text and
 * repository stay off-chain; the on-chain columns come with the +1 slice.
 */
export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    /** README-like page, Markdown. Moderated. */
    bodyMarkdown: text("body_markdown"),
    githubRepoUrl: text("github_repo_url"),
    /** Where the project runs, https only (slice 12). Never opened by the API. */
    demoUrl: text("demo_url"),
    /** Cover (slice 13): name of its files, new at each upload. Null: no cover. */
    coverVersion: uuid("cover_version"),
    coverAlt: text("cover_alt"),
    /** An admin removed the cover. Cleared by the next upload. */
    coverRemovedAt: timestamp("cover_removed_at", { withTimezone: true }),
    /** Last import of the repository's README (slice 2). */
    readmeImportedAt: timestamp("readme_imported_at", { withTimezone: true }),
    /** Owner or admin deletion. Reads ignore deleted projects. */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    /** `(owner) contributedTo (project)` on Intuition, created at the first +1 (ADR 0011 §2c). */
    claimTripleId: text("claim_triple_id"),
    termsTxHash: text("terms_tx_hash"),
    termsPublishedAt: timestamp("terms_published_at", { withTimezone: true }),
    publishAttempts: integer("publish_attempts").notNull().default(0),
    publishError: text("publish_error"),
    nextPublishAt: timestamp("next_publish_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("projects_owner_created_idx").on(table.ownerId, table.createdAt),
    index("projects_created_idx").on(table.createdAt),
  ],
);

/**
 * GitHub account a member connected (projects.md, slice 14), to prove their link
 * with a repository. Apart from `oauthAccounts`: it is not a way to sign in.
 */
export const githubAccounts = pgTable("github_accounts", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /** Durable, unlike the user name. */
  githubId: bigint("github_id", { mode: "number" }).notNull().unique(),
  login: text("login").notNull(),
  showOnProfile: boolean("show_on_profile").notNull().default(false),
  linkedAt: timestamp("linked_at", { withTimezone: true }).notNull().defaultNow(),
});

/** What GitHub says of a project's repository, as last read. */
export const projectRepositories = pgTable(
  "project_repositories",
  {
    projectId: uuid("project_id")
      .primaryKey()
      .references(() => projects.id, { onDelete: "cascade" }),
    /** Null until the first answer. Another id at the same address: another repository. */
    githubRepoId: bigint("github_repo_id", { mode: "number" }),
    fullName: text("full_name"),
    /** Null: not a fork. */
    forkOf: text("fork_of"),
    language: text("language"),
    license: text("license"),
    pushedAt: timestamp("pushed_at", { withTimezone: true }),
    archived: boolean("archived").notNull().default(false),
    /** Checks in a row that found no repository. */
    failures: integer("failures").notNull().default(0),
    checkedAt: timestamp("checked_at", { withTimezone: true }),
    nextCheckAt: timestamp("next_check_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("project_repositories_next_check_idx").on(table.nextCheckAt)],
);

export const repoProofKindEnum = pgEnum("repo_proof_kind", ["owner", "contributor"]);

/** Result of the last check of a member against a project's repository. */
export const projectRepoProofs = pgTable(
  "project_repo_proofs",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The badge. Null: no link found. */
    kind: repoProofKindEnum("kind"),
    commitCount: integer("commit_count"),
    /** Start of the current badge. */
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    /** Checks in a row that did not confirm the badge. */
    failures: integer("failures").notNull().default(0),
    failureReason: text("failure_reason"),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.userId] }),
    index("project_repo_proofs_user_idx").on(table.userId),
  ],
);

export const projectReportReasonEnum = pgEnum("project_report_reason", [
  "inappropriate",
  "spam",
  "not_theirs",
  "other",
]);

/** An update of the project, as a report keeps it. */
export type ReportedUpdate = { authorId: string; body: string; createdAt: string };

/**
 * A member reports a project (projects.md, slice 12). The snapshot keeps what
 * they saw: the owner may change the page before an admin looks.
 */
export const projectReports = pgTable(
  "project_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    reporterId: uuid("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reason: projectReportReasonEnum("reason").notNull(),
    details: text("details"),
    snapshotTitle: text("snapshot_title").notNull(),
    snapshotSummary: text("snapshot_summary").notNull(),
    snapshotDemoUrl: text("snapshot_demo_url"),
    /** Its files are kept while the report is open. Null once they are deleted. */
    snapshotCoverVersion: uuid("snapshot_cover_version"),
    /** The latest updates, newest first (slice 19). Null on older reports. */
    snapshotUpdates: jsonb("snapshot_updates").$type<ReportedUpdate[]>(),
    status: chatReportStatusEnum("status").notNull().default("open"),
    handledBy: uuid("handled_by").references(() => users.id, { onDelete: "set null" }),
    handledAt: timestamp("handled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("project_reports_one_open_idx")
      .on(table.projectId, table.reporterId)
      .where(sql`${table.status} = 'open'`),
    index("project_reports_status_created_idx").on(table.status, table.createdAt),
  ],
);

export const projectContributorStatusEnum = pgEnum("project_contributor_status", [
  "pending",
  "accepted",
  "declined",
  "cancelled",
  "left",
  "removed",
]);

/**
 * Co-contributors and invitations (Docs/product/projects.md, slice 9). Never
 * the owner. One row per project and member: a later invitation reuses it.
 */
export const projectContributors = pgTable(
  "project_contributors",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: projectContributorStatusEnum("status").notNull().default("pending"),
    /** Start of the 30-day expiry and of the owner's daily limit. */
    invitedAt: timestamp("invited_at", { withTimezone: true }).notNull().defaultNow(),
    /** Last answer, departure or removal. */
    statusChangedAt: timestamp("status_changed_at", { withTimezone: true }),
    /**
     * The owner says they contributed (slice 16): at once with an invitation, later
     * for someone who joined through a spot. Null: no credit yet, in the app or
     * on-chain. Kept when they leave.
     */
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    /** Holds one of the project's 10 co-contributor claims (slice 11). */
    termsRequestedAt: timestamp("terms_requested_at", { withTimezone: true }),
    /** `(co-contributor) contributedTo (project)` on Intuition, created at the first +1 that includes them (ADR 0011 §2c). */
    claimTripleId: text("claim_triple_id"),
    termsTxHash: text("terms_tx_hash"),
    termsPublishedAt: timestamp("terms_published_at", { withTimezone: true }),
    publishAttempts: integer("publish_attempts").notNull().default(0),
    publishError: text("publish_error"),
    nextPublishAt: timestamp("next_publish_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("project_contributors_project_user_unique").on(table.projectId, table.userId),
    index("project_contributors_project_status_idx").on(table.projectId, table.status),
    index("project_contributors_user_status_idx").on(table.userId, table.status),
  ],
);

export const projectSpotStatusEnum = pgEnum("project_spot_status", ["open", "filled", "closed"]);

/** Someone the project looks for (Docs/product/projects.md, slice 16). One spot, one person. */
export const projectSpots = pgTable(
  "project_spots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull(),
    status: projectSpotStatusEnum("status").notNull().default("open"),
    /** Start of the 30 days it shows, and of the owner's daily limit. */
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("project_spots_project_status_idx").on(table.projectId, table.status)],
);

/** Updates written by the team (projects.md, slice 19). Deleted ones count for the daily limit. */
export const projectUpdates = pgTable(
  "project_updates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Null once deleted. */
    body: text("body"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    index("project_updates_project_created_idx")
      .on(table.projectId, table.createdAt)
      .where(sql`${table.deletedAt} is null`),
    index("project_updates_author_created_idx").on(table.authorId, table.createdAt),
  ],
);

/** Skills a spot wants, on the project or not. */
export const projectSpotSkills = pgTable(
  "project_spot_skills",
  {
    spotId: uuid("spot_id")
      .notNull()
      .references(() => projectSpots.id, { onDelete: "cascade" }),
    skillId: uuid("skill_id")
      .notNull()
      .references(() => skills.id),
  },
  (table) => [
    uniqueIndex("project_spot_skills_spot_skill_unique").on(table.spotId, table.skillId),
    index("project_spot_skills_skill_idx").on(table.skillId),
  ],
);

export const projectApplicationStatusEnum = pgEnum("project_application_status", [
  "pending",
  "accepted",
  "declined",
  "withdrawn",
  /** The spot was filled by someone else, or closed. */
  "closed",
]);

/** One row per spot and member: applying again reuses it. */
export const projectApplications = pgTable(
  "project_applications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    spotId: uuid("spot_id")
      .notNull()
      .references(() => projectSpots.id, { onDelete: "cascade" }),
    applicantId: uuid("applicant_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Private. Erased unless the application is pending or accepted. */
    message: text("message"),
    status: projectApplicationStatusEnum("status").notNull().default("pending"),
    /** Start of the 30 days it waits, and of the applicant's daily limit. */
    appliedAt: timestamp("applied_at", { withTimezone: true }).notNull().defaultNow(),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    /** When the applicant read the answer. */
    seenAt: timestamp("seen_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("project_applications_spot_applicant_unique").on(table.spotId, table.applicantId),
    index("project_applications_applicant_status_idx").on(table.applicantId, table.status),
  ],
);

export const projectSkills = pgTable(
  "project_skills",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    skillId: uuid("skill_id")
      .notNull()
      .references(() => skills.id),
  },
  (table) => [
    uniqueIndex("project_skills_project_skill_unique").on(
      table.projectId,
      table.skillId,
    ),
    index("project_skills_skill_idx").on(table.skillId),
  ],
);

/**
 * A member's +1 on a project (Docs/product/projects.md, slice 3). One row per
 * voter and project; a withdrawal sets `revoked_at`, a new +1 clears it.
 */
export const projectVotes = pgTable(
  "project_votes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    voterId: uuid("voter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("project_votes_project_voter_unique").on(table.projectId, table.voterId),
    index("project_votes_project_revoked_idx").on(table.projectId, table.revokedAt),
    index("project_votes_voter_updated_idx").on(table.voterId, table.updatedAt),
  ],
);

/**
 * Skills a voter vouches for with their project +1 (projects.md, slice 7).
 * Only skills of the project count; a skill removed from the project stops
 * counting but its rows stay.
 */
export const projectVoteSkills = pgTable(
  "project_vote_skills",
  {
    voteId: uuid("vote_id")
      .notNull()
      .references(() => projectVotes.id, { onDelete: "cascade" }),
    skillId: uuid("skill_id")
      .notNull()
      .references(() => skills.id),
  },
  (table) => [
    uniqueIndex("project_vote_skills_vote_skill_unique").on(table.voteId, table.skillId),
    index("project_vote_skills_skill_idx").on(table.skillId),
  ],
);

/**
 * Skills a co-contributor worked with (Docs/product/projects.md, slice 10).
 * Only skills still on the project count, as for {@link projectVoteSkills}.
 */
export const projectContributorSkills = pgTable(
  "project_contributor_skills",
  {
    contributorId: uuid("contributor_id")
      .notNull()
      .references(() => projectContributors.id, { onDelete: "cascade" }),
    skillId: uuid("skill_id")
      .notNull()
      .references(() => skills.id),
  },
  (table) => [
    uniqueIndex("project_contributor_skills_contributor_skill_unique").on(
      table.contributorId,
      table.skillId,
    ),
    index("project_contributor_skills_skill_idx").on(table.skillId),
  ],
);

/**
 * Co-contributors a +1 includes; the owner always is, without a row. Kept and
 * reopened, never recreated: the id is the source of a deposit in slice 11.
 */
export const projectVoteContributors = pgTable(
  "project_vote_contributors",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    voteId: uuid("vote_id")
      .notNull()
      .references(() => projectVotes.id, { onDelete: "cascade" }),
    contributorId: uuid("contributor_id")
      .notNull()
      .references(() => projectContributors.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** Set when the +1 is withdrawn, cleared when it is given again. */
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("project_vote_contributors_vote_contributor_unique").on(
      table.voteId,
      table.contributorId,
    ),
    index("project_vote_contributors_contributor_idx").on(table.contributorId),
  ],
);
