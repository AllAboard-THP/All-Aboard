import { and, desc, eq, inArray, isNotNull, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import type {
  AdminChatReport,
  AdminChatReportUser,
  BlockedMember,
  ChatReportStatus,
  MessageKind,
} from "@allaboard/types";

import type { AppDatabase } from "../db/client.js";
import {
  chatReports,
  conversationParticipants,
  memberConnections,
  messages,
  userBlocks,
  users,
} from "../db/schema.js";
import { endConnectionBetween } from "../lib/connections.js";
import { directKeyFor } from "../lib/direct-key.js";
import { getMediaStorage } from "../lib/media-storage/index.js";
import { cancelMissionInvitationsBetween } from "../lib/mission-invitations.js";
import { withdrawMissionApplicationsBetween } from "../lib/missions-query.js";
import { withdrawApplicationsBetween } from "../lib/project-spots.js";
import { cancelInvitationsBetween } from "../lib/project-team.js";
import { displayNameFromUser } from "../lib/user-mappers.js";

/**
 * #241 — reports and blocks in the chat.
 * Spec: Docs/product/messaging-essentials.md (decision 4, section 1.4).
 */

export const chatReportReasonSchema = z.enum([
  "spam",
  "harassment",
  "inappropriate",
  "other",
]);

export const createChatReportBodySchema = z
  .object({
    messageId: z.string().uuid().optional(),
    reason: chatReportReasonSchema,
    details: z
      .string()
      .trim()
      .max(1000)
      .optional()
      .transform((v) => (v ? v : undefined)),
    block: z.boolean().optional(),
  })
  .strict();

/** `POST /users/:id/connection/reports`: the same, without a message. */
export const createConnectionReportBodySchema = createChatReportBodySchema.omit({
  messageId: true,
});

export const updateChatReportBodySchema = z
  .object({
    status: z.enum(["open", "resolved", "dismissed"]),
    deleteMessage: z.boolean().optional(),
  })
  .strict()
  .refine((b) => !b.deleteMessage || b.status === "resolved", {
    message: "delete_message_requires_resolved",
  });

export type BlockState = {
  /** The viewer blocked the other person. */
  blockedByMe: boolean;
  /** The other person blocked the viewer. */
  blockedByOther: boolean;
};

export async function loadBlockState(
  db: Pick<AppDatabase, "select">,
  viewerId: string,
  otherId: string,
): Promise<BlockState> {
  const rows = await db
    .select({ blockerId: userBlocks.blockerId })
    .from(userBlocks)
    .where(
      or(
        and(eq(userBlocks.blockerId, viewerId), eq(userBlocks.blockedId, otherId)),
        and(eq(userBlocks.blockerId, otherId), eq(userBlocks.blockedId, viewerId)),
      ),
    );
  return {
    blockedByMe: rows.some((r) => r.blockerId === viewerId),
    blockedByOther: rows.some((r) => r.blockerId === otherId),
  };
}

export function canSendWith(state: BlockState): boolean {
  return !state.blockedByMe && !state.blockedByOther;
}

/** Block state toward every other user in `otherIds`, for the inbox. */
export async function loadBlockStates(
  db: AppDatabase,
  viewerId: string,
  otherIds: string[],
): Promise<Map<string, BlockState>> {
  const states = new Map<string, BlockState>(
    otherIds.map((id) => [id, { blockedByMe: false, blockedByOther: false }]),
  );
  if (otherIds.length === 0) return states;
  const rows = await db
    .select()
    .from(userBlocks)
    .where(
      or(
        and(eq(userBlocks.blockerId, viewerId), inArray(userBlocks.blockedId, otherIds)),
        and(inArray(userBlocks.blockerId, otherIds), eq(userBlocks.blockedId, viewerId)),
      ),
    );
  for (const row of rows) {
    if (row.blockerId === viewerId) {
      states.get(row.blockedId)!.blockedByMe = true;
    } else {
      states.get(row.blockerId)!.blockedByOther = true;
    }
  }
  return states;
}

export async function blockUser(
  db: AppDatabase,
  blockerId: string,
  blockedId: string,
): Promise<void> {
  const theirs = alias(conversationParticipants, "theirs");
  await db.transaction(async (tx) => {
    // First: it waits for a connection request between the two being decided.
    await endConnectionBetween(tx, blockerId, blockedId);
    await tx
      .insert(userBlocks)
      .values({ blockerId, blockedId })
      .onConflictDoNothing();
    // An existing team stays: either can leave, or the owner can remove the other.
    await cancelInvitationsBetween(tx, blockerId, blockedId);
    await withdrawApplicationsBetween(tx, blockerId, blockedId);
    // Missions too. A participant already accepted stays.
    await withdrawMissionApplicationsBetween(tx, blockerId, blockedId);
    await cancelMissionInvitationsBetween(tx, blockerId, blockedId);
    // A message request waiting for the blocker is set aside with the ignored ones.
    await tx
      .update(conversationParticipants)
      .set({ requestState: "ignored", updatedAt: new Date() })
      .where(
        and(
          eq(conversationParticipants.userId, blockerId),
          eq(conversationParticipants.requestState, "pending"),
          inArray(
            conversationParticipants.conversationId,
            tx
              .select({ id: theirs.conversationId })
              .from(theirs)
              .where(eq(theirs.userId, blockedId)),
          ),
        ),
      );
  });
}

export async function unblockUser(
  db: AppDatabase,
  blockerId: string,
  blockedId: string,
): Promise<void> {
  await db
    .delete(userBlocks)
    .where(and(eq(userBlocks.blockerId, blockerId), eq(userBlocks.blockedId, blockedId)));
}

/** Everyone the viewer blocked, newest first. */
export async function loadBlockedMembers(
  db: AppDatabase,
  viewerId: string,
): Promise<BlockedMember[]> {
  const rows = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      email: users.email,
      avatarUrl: users.avatarUrl,
      blockedAt: userBlocks.createdAt,
    })
    .from(userBlocks)
    .innerJoin(users, eq(users.id, userBlocks.blockedId))
    .where(eq(userBlocks.blockerId, viewerId))
    .orderBy(desc(userBlocks.createdAt), users.id);
  return rows.map((row) => ({
    id: row.id,
    displayName: displayNameFromUser(row),
    ...(row.avatarUrl ? { avatarUrl: row.avatarUrl } : {}),
    blockedAt: row.blockedAt.toISOString(),
  }));
}

type MessageRow = typeof messages.$inferSelect;

export async function insertChatReport(
  db: AppDatabase,
  input: {
    reporterId: string;
    reportedUserId: string;
    /** What is reported: a message or the person, in a conversation, or a connection request. */
    conversationId?: string;
    message?: MessageRow | null;
    connectionRequest?: { note: string | null; requestedAt: Date };
    reason: z.infer<typeof chatReportReasonSchema>;
    details?: string;
  },
) {
  const { message, connectionRequest } = input;
  const [row] = await db
    .insert(chatReports)
    .values({
      reporterId: input.reporterId,
      reportedUserId: input.reportedUserId,
      source: connectionRequest ? "connection_request" : "message",
      conversationId: input.conversationId ?? null,
      messageId: message?.id ?? null,
      snapshotKind: message?.messageKind ?? null,
      snapshotBody: message?.body ?? connectionRequest?.note ?? null,
      snapshotAttachmentKey: message?.attachmentKey ?? null,
      snapshotAttachmentMime: message?.attachmentMime ?? null,
      snapshotCreatedAt: message?.createdAt ?? connectionRequest?.requestedAt ?? null,
      reason: input.reason,
      details: input.details ?? null,
    })
    .returning();
  return row!;
}

/** An open report by this reporter on this message (one per message is enough). */
export async function findOpenReportOnMessage(
  db: AppDatabase,
  reporterId: string,
  messageId: string,
) {
  const rows = await db
    .select({ id: chatReports.id })
    .from(chatReports)
    .where(
      and(
        eq(chatReports.reporterId, reporterId),
        eq(chatReports.messageId, messageId),
        eq(chatReports.status, "open"),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

/** An open report by this reporter on a connection request of this member. */
export async function findOpenReportOnConnection(
  db: AppDatabase,
  reporterId: string,
  reportedUserId: string,
) {
  const rows = await db
    .select({ id: chatReports.id })
    .from(chatReports)
    .where(
      and(
        eq(chatReports.source, "connection_request"),
        eq(chatReports.reporterId, reporterId),
        eq(chatReports.reportedUserId, reportedUserId),
        eq(chatReports.status, "open"),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

/** The request a report is about, while its note is still there. */
const reportedRequest = (report: Pick<ReportRow, "reporterId" | "reportedUserId" | "snapshotCreatedAt">) =>
  and(
    eq(memberConnections.pairKey, directKeyFor(report.reporterId, report.reportedUserId)),
    eq(memberConnections.requesterId, report.reportedUserId),
    eq(memberConnections.requestedAt, report.snapshotCreatedAt!),
    isNotNull(memberConnections.note),
  );

/** An admin deletes the note of a reported request. The request itself stays. */
export async function eraseReportedNote(db: AppDatabase, report: ReportRow): Promise<void> {
  if (!report.snapshotCreatedAt) return;
  await db
    .update(memberConnections)
    .set({ note: null, updatedAt: new Date() })
    .where(reportedRequest(report));
}

/**
 * Media keys an open report still needs as evidence. Deleting the message
 * keeps these objects, and the cleanup job counts them as referenced.
 */
export async function loadOpenReportMediaKeys(
  db: AppDatabase,
  keys?: string[],
): Promise<Set<string>> {
  if (keys && keys.length === 0) return new Set();
  const rows = await db
    .select({ key: chatReports.snapshotAttachmentKey })
    .from(chatReports)
    .where(
      and(
        eq(chatReports.status, "open"),
        isNotNull(chatReports.snapshotAttachmentKey),
        ...(keys ? [inArray(chatReports.snapshotAttachmentKey, keys)] : []),
      ),
    );
  return new Set(rows.map((r) => r.key!).filter(Boolean));
}

type ReportRow = typeof chatReports.$inferSelect;
type UserRow = typeof users.$inferSelect;

function toAdminUser(row: Pick<UserRow, "id" | "fullName" | "email">): AdminChatReportUser {
  return { id: row.id, displayName: displayNameFromUser(row), email: row.email };
}

async function toAdminReport(
  row: ReportRow,
  usersById: Map<string, UserRow>,
  liveMessageIds: Set<string>,
  /** Reports on a connection request whose note is still there. */
  liveNoteReportIds: Set<string>,
): Promise<AdminChatReport> {
  const reporter = usersById.get(row.reporterId)!;
  const reported = usersById.get(row.reportedUserId)!;
  const handler = row.handledBy ? usersById.get(row.handledBy) : undefined;
  const report: AdminChatReport = {
    id: row.id,
    reason: row.reason,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    reporter: toAdminUser(reporter),
    reportedUser: toAdminUser(reported),
    source: row.source,
    ...(row.conversationId ? { conversationId: row.conversationId } : {}),
    ...(row.source === "connection_request" && row.snapshotCreatedAt ?
      {
        connectionRequest: {
          ...(row.snapshotBody ? { note: row.snapshotBody } : {}),
          sentAt: row.snapshotCreatedAt.toISOString(),
          erasedSince: !liveNoteReportIds.has(row.id),
        },
      }
    : {}),
    ...(row.details ? { details: row.details } : {}),
    ...(row.handledAt ? { handledAt: row.handledAt.toISOString() } : {}),
    ...(handler ? { handledBy: toAdminUser(handler) } : {}),
  };
  if (row.snapshotKind && row.snapshotCreatedAt) {
    // The object is kept while the report is open; once closed it may be gone.
    const withMedia =
      row.snapshotAttachmentKey && row.snapshotAttachmentMime && row.status === "open";
    report.message = {
      ...(row.messageId ? { id: row.messageId } : {}),
      kind: row.snapshotKind as MessageKind,
      ...(row.snapshotBody ? { body: row.snapshotBody } : {}),
      createdAt: row.snapshotCreatedAt.toISOString(),
      ...(withMedia
        ? {
            attachment: {
              url: await getMediaStorage().resolveUrl(row.snapshotAttachmentKey!),
              mimeType: row.snapshotAttachmentMime!,
            },
          }
        : {}),
      deletedSince: !row.messageId || !liveMessageIds.has(row.messageId),
    };
  }
  return report;
}

export async function loadAdminChatReports(
  db: AppDatabase,
  filter: { status?: ChatReportStatus; ids?: string[] },
): Promise<AdminChatReport[]> {
  const rows = await db
    .select()
    .from(chatReports)
    .where(
      and(
        ...(filter.status ? [eq(chatReports.status, filter.status)] : []),
        ...(filter.ids ? [inArray(chatReports.id, filter.ids)] : []),
      ),
    )
    .orderBy(desc(chatReports.createdAt))
    .limit(200);
  if (rows.length === 0) return [];

  const userIds = [
    ...new Set(
      rows.flatMap((r) => [r.reporterId, r.reportedUserId, ...(r.handledBy ? [r.handledBy] : [])]),
    ),
  ];
  const userRows = await db.select().from(users).where(inArray(users.id, userIds));
  const usersById = new Map(userRows.map((u) => [u.id, u]));

  const messageIds = rows.map((r) => r.messageId).filter((id): id is string => Boolean(id));
  const live = messageIds.length
    ? await db
        .select({ id: messages.id, deletedAt: messages.deletedAt })
        .from(messages)
        .where(inArray(messages.id, messageIds))
    : [];
  const liveMessageIds = new Set(live.filter((m) => !m.deletedAt).map((m) => m.id));

  const liveNotes =
    rows.some((row) => row.source === "connection_request") ?
      await db
        .select({ id: chatReports.id })
        .from(chatReports)
        .innerJoin(
          memberConnections,
          and(
            eq(memberConnections.requesterId, chatReports.reportedUserId),
            eq(memberConnections.recipientId, chatReports.reporterId),
            eq(memberConnections.requestedAt, chatReports.snapshotCreatedAt),
            isNotNull(memberConnections.note),
          ),
        )
        .where(inArray(chatReports.id, rows.map((row) => row.id)))
    : [];
  const liveNoteReportIds = new Set(liveNotes.map((row) => row.id));

  return Promise.all(
    rows.map((row) => toAdminReport(row, usersById, liveMessageIds, liveNoteReportIds)),
  );
}

export async function findChatReport(db: AppDatabase, id: string) {
  const rows = await db.select().from(chatReports).where(eq(chatReports.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function setChatReportStatus(
  db: AppDatabase,
  id: string,
  status: ChatReportStatus,
  adminId: string,
): Promise<void> {
  const reopened = status === "open";
  await db
    .update(chatReports)
    .set({
      status,
      handledBy: reopened ? null : adminId,
      handledAt: reopened ? null : new Date(),
    })
    .where(eq(chatReports.id, id));
}
