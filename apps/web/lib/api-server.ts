import type {
  AdminChatReport,
  AdminChatReportsResponse,
  AdminDashboardResponse,
  AdminDenylistPatternsResponse,
  AdminModerationResponse,
  AdminProjectReport,
  AdminProjectReportsResponse,
  AdminSubjectRequestsResponse,
  AdminUserSummary,
  AdminUsersResponse,
  AuthMeResponse,
  CertificationEligibilityResponse,
  ChatMessage,
  ChatMessageAttachment,
  ConversationInboxItem,
  ConversationParticipantSummary,
  ConversationRequestFields,
  ConversationsListResponse,
  ConversationSummary,
  CreateConversationResponse,
  CreateMessageResponse,
  DenylistPattern,
  FeedProject,
  FeedResponse,
  GoogleConfigResponse,
  HelpRequest,
  HelpRequestDetailResponse,
  HelpSuggestionsResponse,
  MarkConversationReadResponse,
  MemberSearchResponse,
  MentorDashboardResponse,
  MentorFeedItem,
  MentorFeedResponse,
  Mission,
  MissionAlertsResponse,
  MissionInvitationsResponse,
  MissionResponse,
  Project,
  MyProjectApplicationsResponse,
  ProjectInvitationsResponse,
  ProjectSpotsResponse,
  ProjectResponse,
  ProjectSuggestionsAvailabilityResponse,
  ProjectTeamResponse,
  ProjectsResponse,
  MissionsResponse,
  MyMissionApplicationsResponse,
  MyMissionInvitationsResponse,
  MyMissionsResponse,
  MessagesListResponse,
  MeBadgesResponse,
  MyBlocksResponse,
  MyConnectionsResponse,
  MyConnectionsState,
  MyHelpRequestsResponse,
  PublicUserResponse,
  Resource,
  ResourceDetailResponse,
  ResourcesListResponse,
  Response,
  SkillsResponse,
  SharedContext,
  Subject,
  SubjectRequestStatus,
  SubjectSummary,
  SubjectsResponse,
  SubjectDetailResponse,
  ResourceVotesResponse,
  UserCertificationsResponse,
  UserConnectionResponse,
  UserConnectionsResponse,
  UserContactResponse,
  UserResourceScoreResponse,
  UserExperiencesResponse,
  UserMissionsResponse,
  UserProjectSkillVouchesResponse,
  UserProjectsResponse,
  UserRole,
} from "@allaboard/types";

import { buildMemberSearchQuery, type MemberSearchParams } from "@/lib/member-search";
import { CACHE_TAGS } from "@/lib/cache-tags";
import {
  buildFeedQueryString,
  FEED_DEFAULT_LIMIT,
  type FeedPageParams,
} from "@/lib/feed-search-params";
import {
  buildPublicUserQueryString,
  PUBLIC_USER_DEFAULT_LIMIT,
  type PublicUserPageParams,
} from "@/lib/user-search-params";

const DEFAULT_API_URL = "http://127.0.0.1:4000";

export function getApiBaseUrl(): string {
  const raw = process.env.API_URL?.trim();
  return raw && raw.length > 0 ? raw.replace(/\/$/, "") : DEFAULT_API_URL;
}

function isHelpRequest(value: unknown): value is HelpRequest {
  if (typeof value !== "object" || value === null) return false;
  const o = value as Record<string, unknown>;
  const tagsOk =
    o.tags === undefined ||
    o.tags === null ||
    (Array.isArray(o.tags) && o.tags.every((x) => typeof x === "string"));
  return (
    typeof o.id === "string" &&
    typeof o.title === "string" &&
    typeof o.authorId === "string" &&
    typeof o.createdAt === "string" &&
    tagsOk
  );
}

function isResponse(value: unknown): value is Response {
  if (typeof value !== "object" || value === null) return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.id === "string" &&
    typeof o.helpRequestId === "string" &&
    typeof o.body === "string" &&
    typeof o.authorId === "string"
  );
}

/**
 * A line this version can show. News of a kind it does not know yet, from an
 * API one version ahead, is left out instead of taking the feed down.
 */
function isFeedProject(value: unknown): value is FeedProject {
  if (typeof value !== "object" || value === null) return false;
  const { project, news } = value as Partial<FeedProject>;
  return (
    typeof project?.id === "string" &&
    typeof project.title === "string" &&
    Array.isArray(project.skills) &&
    Array.isArray(project.openSpots) &&
    (news?.kind === "created" || news?.kind === "spot" || news?.kind === "update") &&
    typeof news.text === "string" &&
    typeof news.date === "string" &&
    typeof news.person?.displayName === "string"
  );
}

export function parseFeedResponse(data: unknown): FeedResponse {
  if (typeof data !== "object" || data === null) {
    throw new Error("Invalid feed: expected object");
  }
  const o = data as Record<string, unknown>;
  if (!Array.isArray(o.items)) {
    throw new Error("Invalid feed: items must be an array");
  }
  if (!o.items.every(isHelpRequest)) {
    throw new Error("Invalid feed: item shape");
  }
  const result: FeedResponse = { items: o.items };
  if (Array.isArray(o.projects)) {
    result.projects = o.projects.filter(isFeedProject);
  }
  if (o.pagination !== undefined) {
    if (typeof o.pagination !== "object" || o.pagination === null) {
      throw new Error("Invalid feed: pagination shape");
    }
    const p = o.pagination as Record<string, unknown>;
    if (
      typeof p.page !== "number" ||
      typeof p.limit !== "number" ||
      typeof p.total !== "number"
    ) {
      throw new Error("Invalid feed: pagination shape");
    }
    result.pagination = {
      page: p.page,
      limit: p.limit,
      total: p.total,
    };
  }
  if (o.widgets !== undefined) {
    if (typeof o.widgets !== "object" || o.widgets === null) {
      throw new Error("Invalid feed: widgets shape");
    }
    const w = o.widgets as Record<string, unknown>;
    if (w.unanswered !== undefined) {
      if (
        !Array.isArray(w.unanswered) ||
        !w.unanswered.every(isHelpRequest)
      ) {
        throw new Error("Invalid feed: widgets.unanswered shape");
      }
      result.widgets = { unanswered: w.unanswered };
    }
  }
  return result;
}

export function parseHelpRequestDetailResponse(
  data: unknown,
): HelpRequestDetailResponse {
  if (typeof data !== "object" || data === null) {
    throw new Error("Invalid detail: expected object");
  }
  const o = data as Record<string, unknown>;
  if (!isHelpRequest(o.item)) {
    throw new Error("Invalid detail: item shape");
  }
  if (o.responses !== undefined) {
    if (!Array.isArray(o.responses)) {
      throw new Error("Invalid detail: responses must be an array");
    }
    if (!o.responses.every(isResponse)) {
      throw new Error("Invalid detail: response shape");
    }
  }
  let certificationFilter: HelpRequestDetailResponse["certificationFilter"];
  if (o.certificationFilter !== undefined) {
    if (typeof o.certificationFilter !== "object" || o.certificationFilter === null) {
      throw new Error("Invalid detail: certificationFilter shape");
    }
    const cf = o.certificationFilter as Record<string, unknown>;
    if (
      cf.applied !== true ||
      typeof cf.totalCount !== "number" ||
      typeof cf.visibleCount !== "number"
    ) {
      throw new Error("Invalid detail: certificationFilter shape");
    }
    certificationFilter = {
      applied: true,
      totalCount: cf.totalCount,
      visibleCount: cf.visibleCount,
    };
  }
  return {
    item: o.item,
    ...(Array.isArray(o.responses) ? { responses: o.responses } : {}),
    ...(certificationFilter ? { certificationFilter } : {}),
  };
}

function isMentorFeedItem(value: unknown): value is MentorFeedItem {
  if (!isHelpRequest(value)) return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.responseCount === "number" &&
    Number.isInteger(o.responseCount) &&
    o.responseCount >= 0 &&
    (o.lastResponseAt === null || typeof o.lastResponseAt === "string") &&
    typeof o.hasUnreadForMentor === "boolean"
  );
}

export function parseMentorFeedResponse(data: unknown): MentorFeedResponse {
  if (typeof data !== "object" || data === null) {
    throw new Error("Invalid mentor feed: expected object");
  }
  const o = data as Record<string, unknown>;
  if (!Array.isArray(o.items)) {
    throw new Error("Invalid mentor feed: items must be an array");
  }
  if (!o.items.every(isMentorFeedItem)) {
    throw new Error("Invalid mentor feed: item shape");
  }
  return { items: o.items };
}

export function parseAuthMeResponse(data: unknown): AuthMeResponse {
  if (typeof data !== "object" || data === null) {
    throw new Error("Invalid auth/me: expected object");
  }
  const o = data as Record<string, unknown>;
  if (typeof o.userId !== "string") {
    throw new Error("Invalid auth/me: userId");
  }
  if (o.role !== "student" && o.role !== "mentor" && o.role !== "admin") {
    throw new Error("Invalid auth/me: role");
  }
  const result: AuthMeResponse = { userId: o.userId, role: o.role };
  if (typeof o.displayName === "string") result.displayName = o.displayName;
  if (typeof o.fullName === "string") result.fullName = o.fullName;
  if (typeof o.headline === "string") result.headline = o.headline;
  if (typeof o.bio === "string") result.bio = o.bio;
  if (typeof o.avatarUrl === "string") result.avatarUrl = o.avatarUrl;
  if (typeof o.educationLevel === "string") {
    result.educationLevel = o.educationLevel;
  }
  if (typeof o.cguAcceptedAt === "string") {
    result.cguAcceptedAt = o.cguAcceptedAt;
  }
  if (typeof o.notifyOnComment === "boolean") {
    result.notifyOnComment = o.notifyOnComment;
  }
  if (typeof o.notifyOnMessage === "boolean") {
    result.notifyOnMessage = o.notifyOnMessage;
  }
  if (typeof o.notifyOnMission === "boolean") {
    result.notifyOnMission = o.notifyOnMission;
  }
  if (
    o.contactPolicy === "everyone" ||
    o.contactPolicy === "shared_context" ||
    o.contactPolicy === "nobody"
  ) {
    result.contactPolicy = o.contactPolicy;
  }
  if (o.connectionsVisibility === "only_me" || o.connectionsVisibility === "connections") {
    result.connectionsVisibility = o.connectionsVisibility;
  }
  // Null means "never asked", which an older API does not say.
  if (typeof o.searchable === "boolean" || o.searchable === null) {
    result.searchable = o.searchable;
  }
  if (
    Array.isArray(o.certificationTags) &&
    o.certificationTags.every((t) => typeof t === "string")
  ) {
    result.certificationTags = o.certificationTags;
  }
  if (Array.isArray(o.competenceSubjects)) {
    result.competenceSubjects = o.competenceSubjects as AuthMeResponse["competenceSubjects"];
  }
  return result;
}

function isSubject(value: unknown): value is Subject {
  if (typeof value !== "object" || value === null) return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.id === "string" &&
    typeof o.name === "string" &&
    typeof o.slug === "string" &&
    typeof o.icon === "string" &&
    typeof o.accentColor === "string" &&
    typeof o.postsCount === "number"
  );
}

export function parseSubjectsResponse(data: unknown): SubjectsResponse {
  if (typeof data !== "object" || data === null) {
    throw new Error("Invalid subjects: expected object");
  }
  const o = data as Record<string, unknown>;
  if (!Array.isArray(o.items)) {
    throw new Error("Invalid subjects: items must be an array");
  }
  if (!o.items.every(isSubject)) {
    throw new Error("Invalid subjects: item shape");
  }
  return { items: o.items };
}

export function parseSubjectDetailResponse(data: unknown): SubjectDetailResponse {
  if (typeof data !== "object" || data === null) {
    throw new Error("Invalid subject detail: expected object");
  }
  const o = data as Record<string, unknown>;
  if (!isSubject(o.item)) {
    throw new Error("Invalid subject detail: item shape");
  }
  return { item: o.item };
}

function isSubjectSummary(value: unknown): value is SubjectSummary {
  if (typeof value !== "object" || value === null) return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.id === "string" &&
    typeof o.name === "string" &&
    typeof o.slug === "string" &&
    typeof o.icon === "string" &&
    typeof o.accentColor === "string"
  );
}

function isResource(value: unknown): value is Resource {
  if (typeof value !== "object" || value === null) return false;
  const o = value as Record<string, unknown>;
  const statusOk =
    o.status === "pending" ||
    o.status === "published" ||
    o.status === "rejected";
  const tagsOk =
    o.tags === undefined ||
    (Array.isArray(o.tags) && o.tags.every((x) => typeof x === "string"));
  const subjectOk =
    o.subject === undefined ||
    o.subject === null ||
    isSubjectSummary(o.subject);
  return (
    typeof o.id === "string" &&
    typeof o.title === "string" &&
    typeof o.body === "string" &&
    typeof o.authorId === "string" &&
    statusOk &&
    typeof o.createdAt === "string" &&
    typeof o.updatedAt === "string" &&
    tagsOk &&
    subjectOk &&
    (o.subjectId === undefined || typeof o.subjectId === "string")
  );
}

export function parseResourcesListResponse(data: unknown): ResourcesListResponse {
  if (typeof data !== "object" || data === null) {
    throw new Error("Invalid resources list: expected object");
  }
  const o = data as Record<string, unknown>;
  if (!Array.isArray(o.items)) {
    throw new Error("Invalid resources list: items must be an array");
  }
  if (!o.items.every(isResource)) {
    throw new Error("Invalid resources list: item shape");
  }
  if (typeof o.pagination !== "object" || o.pagination === null) {
    throw new Error("Invalid resources list: pagination shape");
  }
  const p = o.pagination as Record<string, unknown>;
  if (
    typeof p.page !== "number" ||
    typeof p.limit !== "number" ||
    typeof p.total !== "number"
  ) {
    throw new Error("Invalid resources list: pagination shape");
  }
  return {
    items: o.items,
    pagination: { page: p.page, limit: p.limit, total: p.total },
  };
}

export function parseResourceDetailResponse(
  data: unknown,
): ResourceDetailResponse {
  if (typeof data !== "object" || data === null) {
    throw new Error("Invalid resource detail: expected object");
  }
  const o = data as Record<string, unknown>;
  if (!isResource(o.item)) {
    throw new Error("Invalid resource detail: item shape");
  }
  return { item: o.item };
}

function isMentorDashboardStats(
  value: unknown,
): value is MentorDashboardResponse["stats"] {
  if (typeof value !== "object" || value === null) return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.myResourcesCount === "number" &&
    typeof o.pendingResourcesCount === "number" &&
    typeof o.helpMentorQueueCount === "number"
  );
}

export function parseMentorDashboardResponse(
  data: unknown,
): MentorDashboardResponse {
  if (typeof data !== "object" || data === null) {
    throw new Error("Invalid mentor dashboard: expected object");
  }
  const o = data as Record<string, unknown>;
  if (!isMentorDashboardStats(o.stats)) {
    throw new Error("Invalid mentor dashboard: stats shape");
  }
  if (!Array.isArray(o.myResources)) {
    throw new Error("Invalid mentor dashboard: myResources must be an array");
  }
  if (!o.myResources.every(isResource)) {
    throw new Error("Invalid mentor dashboard: myResources item shape");
  }
  if (!Array.isArray(o.pendingResources)) {
    throw new Error("Invalid mentor dashboard: pendingResources must be an array");
  }
  if (!o.pendingResources.every(isResource)) {
    throw new Error("Invalid mentor dashboard: pendingResources item shape");
  }
  if (!Array.isArray(o.helpMentorQueue)) {
    throw new Error("Invalid mentor dashboard: helpMentorQueue must be an array");
  }
  if (!o.helpMentorQueue.every(isHelpRequest)) {
    throw new Error("Invalid mentor dashboard: helpMentorQueue item shape");
  }
  return {
    stats: o.stats,
    myResources: o.myResources,
    pendingResources: o.pendingResources,
    helpMentorQueue: o.helpMentorQueue,
  };
}

function isAdminDashboardStats(
  value: unknown,
): value is AdminDashboardResponse["stats"] {
  if (typeof value !== "object" || value === null) return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.totalUsers === "number" &&
    typeof o.totalHelpRequests === "number" &&
    typeof o.flaggedCount === "number" &&
    typeof o.pendingSubjectRequests === "number" &&
    typeof o.pendingResources === "number"
  );
}

/** An API one version behind does not count project reports yet. */
function withReportCount(stats: AdminDashboardResponse["stats"]): AdminDashboardResponse["stats"] {
  return { ...stats, openProjectReports: stats.openProjectReports ?? 0 };
}

export function parseAdminDashboardResponse(
  data: unknown,
): AdminDashboardResponse {
  if (typeof data !== "object" || data === null) {
    throw new Error("Invalid admin dashboard: expected object");
  }
  const o = data as Record<string, unknown>;
  if (!isAdminDashboardStats(o.stats)) {
    throw new Error("Invalid admin dashboard: stats shape");
  }
  if (!Array.isArray(o.recentHelpRequests)) {
    throw new Error("Invalid admin dashboard: recentHelpRequests must be an array");
  }
  if (!o.recentHelpRequests.every(isHelpRequest)) {
    throw new Error("Invalid admin dashboard: recentHelpRequests item shape");
  }
  return {
    stats: withReportCount(o.stats),
    recentHelpRequests: o.recentHelpRequests,
  };
}

function isAdminModerationFlaggedResponse(
  value: unknown,
): value is AdminModerationResponse["flaggedResponses"][number] {
  if (typeof value !== "object" || value === null) return false;
  const o = value as Record<string, unknown>;
  if (!isResponse(o.item)) return false;
  if (o.helpRequest !== undefined && !isHelpRequest(o.helpRequest)) return false;
  return true;
}

export function parseAdminModerationResponse(
  data: unknown,
): AdminModerationResponse {
  if (typeof data !== "object" || data === null) {
    throw new Error("Invalid admin moderation: expected object");
  }
  const o = data as Record<string, unknown>;
  if (!Array.isArray(o.flaggedHelpRequests)) {
    throw new Error("Invalid admin moderation: flaggedHelpRequests must be an array");
  }
  if (!o.flaggedHelpRequests.every(isHelpRequest)) {
    throw new Error("Invalid admin moderation: flaggedHelpRequests item shape");
  }
  if (!Array.isArray(o.flaggedResponses)) {
    throw new Error("Invalid admin moderation: flaggedResponses must be an array");
  }
  if (!o.flaggedResponses.every(isAdminModerationFlaggedResponse)) {
    throw new Error("Invalid admin moderation: flaggedResponses item shape");
  }
  return {
    flaggedHelpRequests: o.flaggedHelpRequests,
    flaggedResponses: o.flaggedResponses,
  };
}

function isDenylistPattern(value: unknown): value is DenylistPattern {
  if (typeof value !== "object" || value === null) return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.id === "string" &&
    typeof o.label === "string" &&
    typeof o.pattern === "string" &&
    typeof o.active === "boolean" &&
    typeof o.createdAt === "string" &&
    typeof o.updatedAt === "string"
  );
}

export function parseAdminDenylistPatternsResponse(
  data: unknown,
): AdminDenylistPatternsResponse {
  if (typeof data !== "object" || data === null) {
    throw new Error("Invalid denylist patterns: expected object");
  }
  const o = data as Record<string, unknown>;
  if (!Array.isArray(o.items)) {
    throw new Error("Invalid denylist patterns: items must be an array");
  }
  if (!o.items.every(isDenylistPattern)) {
    throw new Error("Invalid denylist patterns: item shape");
  }
  return { items: o.items };
}

function isUserRole(value: unknown): value is UserRole {
  return value === "student" || value === "mentor" || value === "admin";
}

function isAdminUserSummary(value: unknown): value is AdminUserSummary {
  if (typeof value !== "object" || value === null) return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.id === "string" &&
    typeof o.email === "string" &&
    isUserRole(o.role) &&
    typeof o.displayName === "string" &&
    typeof o.createdAt === "string"
  );
}

export function parseAdminUsersResponse(data: unknown): AdminUsersResponse {
  if (typeof data !== "object" || data === null) {
    throw new Error("Invalid admin users: expected object");
  }
  const o = data as Record<string, unknown>;
  if (!Array.isArray(o.items)) {
    throw new Error("Invalid admin users: items must be an array");
  }
  if (!o.items.every(isAdminUserSummary)) {
    throw new Error("Invalid admin users: item shape");
  }
  return { items: o.items };
}

function isSubjectRequestStatus(value: unknown): value is SubjectRequestStatus {
  return value === "pending" || value === "approved" || value === "rejected";
}

function isAdminSubjectRequestItem(
  value: unknown,
): value is AdminSubjectRequestsResponse["pending"][number] {
  if (typeof value !== "object" || value === null) return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.id === "string" &&
    typeof o.name === "string" &&
    isSubjectRequestStatus(o.status) &&
    typeof o.createdAt === "string" &&
    typeof o.updatedAt === "string" &&
    typeof o.authorId === "string" &&
    (o.description === undefined || typeof o.description === "string") &&
    (o.authorEmail === undefined || typeof o.authorEmail === "string") &&
    (o.authorDisplayName === undefined || typeof o.authorDisplayName === "string")
  );
}

export function parseAdminSubjectRequestsResponse(
  data: unknown,
): AdminSubjectRequestsResponse {
  if (typeof data !== "object" || data === null) {
    throw new Error("Invalid subject requests: expected object");
  }
  const o = data as Record<string, unknown>;
  for (const key of ["pending", "approved", "rejected"] as const) {
    if (!Array.isArray(o[key])) {
      throw new Error(`Invalid subject requests: ${key} must be an array`);
    }
    if (!o[key].every(isAdminSubjectRequestItem)) {
      throw new Error(`Invalid subject requests: ${key} item shape`);
    }
  }
  return {
    pending: o.pending as AdminSubjectRequestsResponse["pending"],
    approved: o.approved as AdminSubjectRequestsResponse["approved"],
    rejected: o.rejected as AdminSubjectRequestsResponse["rejected"],
  };
}

function isChatMessageAttachment(
  value: unknown,
): value is ChatMessageAttachment {
  if (typeof value !== "object" || value === null) return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.url === "string" &&
    typeof o.mimeType === "string" &&
    typeof o.sizeBytes === "number" &&
    (o.durationMs === undefined || typeof o.durationMs === "number") &&
    (o.source === undefined ||
      o.source === "microphone" ||
      o.source === "camera" ||
      o.source === "screen" ||
      o.source === "upload") &&
    (o.name === undefined || typeof o.name === "string")
  );
}

function isChatMessage(value: unknown): value is ChatMessage {
  if (typeof value !== "object" || value === null) return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.id === "string" &&
    (o.kind === "text" ||
      o.kind === "audio" ||
      o.kind === "video" ||
      o.kind === "image" ||
      o.kind === "file") &&
    (o.body === undefined || typeof o.body === "string") &&
    (o.attachment === undefined || isChatMessageAttachment(o.attachment)) &&
    typeof o.userId === "string" &&
    typeof o.userName === "string" &&
    typeof o.createdAt === "string" &&
    o.type === "message" &&
    (o.avatarUrl === undefined || typeof o.avatarUrl === "string")
  );
}

function isConversationParticipantSummary(
  value: unknown,
): value is ConversationParticipantSummary {
  if (typeof value !== "object" || value === null) return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.id === "string" &&
    typeof o.displayName === "string" &&
    (o.avatarUrl === undefined || typeof o.avatarUrl === "string")
  );
}

function isConversationInboxItem(value: unknown): value is ConversationInboxItem {
  if (typeof value !== "object" || value === null) return false;
  const o = value as Record<string, unknown>;
  if (
    typeof o.id !== "string" ||
    typeof o.updatedAt !== "string" ||
    typeof o.unreadCount !== "number" ||
    !isConversationParticipantSummary(o.otherParticipant)
  ) {
    return false;
  }
  if (o.topic !== undefined && typeof o.topic !== "string") return false;
  if (o.lastMessage !== undefined && !isChatMessage(o.lastMessage)) return false;
  return true;
}

function isConversationSummary(value: unknown): value is ConversationSummary {
  if (typeof value !== "object" || value === null) return false;
  const o = value as Record<string, unknown>;
  if (
    typeof o.id !== "string" ||
    typeof o.updatedAt !== "string" ||
    !isConversationParticipantSummary(o.otherParticipant)
  ) {
    return false;
  }
  if (o.topic !== undefined && typeof o.topic !== "string") return false;
  return true;
}

export function parseConversationsListResponse(
  data: unknown,
): ConversationsListResponse {
  if (typeof data !== "object" || data === null) {
    throw new Error("Invalid conversations list: expected object");
  }
  const o = data as Record<string, unknown>;
  if (!Array.isArray(o.items)) {
    throw new Error("Invalid conversations list: items must be an array");
  }
  if (!o.items.every(isConversationInboxItem)) {
    throw new Error("Invalid conversations list: item shape");
  }
  return { items: o.items };
}

export function parseCreateConversationResponse(
  data: unknown,
): CreateConversationResponse {
  if (typeof data !== "object" || data === null) {
    throw new Error("Invalid create conversation: expected object");
  }
  const o = data as Record<string, unknown>;
  if (!isConversationSummary(o.item)) {
    throw new Error("Invalid create conversation: item shape");
  }
  return { item: o.item };
}

function parseSharedContext(value: unknown): SharedContext | null {
  if (typeof value !== "object" || value === null) return null;
  const { kind, id, title, answeredBy } = value as Record<string, unknown>;
  if (typeof id !== "string" || typeof title !== "string") return null;
  if (kind === "project" || kind === "mission") return { kind, id, title };
  if (kind === "help" && (answeredBy === "me" || answeredBy === "them")) {
    return { kind, id, title, answeredBy };
  }
  return null;
}

/** Message request fields (connections.md, slice 1). Missing on an older API. */
function parseRequestFields(o: Record<string, unknown>): ConversationRequestFields {
  const context = parseSharedContext(o.context);
  return {
    ...(o.requestState === "accepted" || o.requestState === "pending" || o.requestState === "ignored" ?
      { requestState: o.requestState }
    : {}),
    ...((
      o.sendBlocker === "blocked" ||
      o.sendBlocker === "request_pending" ||
      o.sendBlocker === "contact_not_allowed"
    ) ?
      { sendBlocker: o.sendBlocker }
    : {}),
    ...(o.nextMessageIsRequest === true ? { nextMessageIsRequest: true } : {}),
    ...(context ? { context } : {}),
  };
}

export function parseMessagesListResponse(data: unknown): MessagesListResponse {
  if (typeof data !== "object" || data === null) {
    throw new Error("Invalid messages list: expected object");
  }
  const o = data as Record<string, unknown>;
  if (!Array.isArray(o.items)) {
    throw new Error("Invalid messages list: items must be an array");
  }
  if (!o.items.every(isChatMessage)) {
    throw new Error("Invalid messages list: item shape");
  }
  if (typeof o.pagination !== "object" || o.pagination === null) {
    throw new Error("Invalid messages list: pagination shape");
  }
  const p = o.pagination as Record<string, unknown>;
  if (
    typeof p.page !== "number" ||
    typeof p.limit !== "number" ||
    typeof p.total !== "number"
  ) {
    throw new Error("Invalid messages list: pagination shape");
  }
  return {
    items: o.items,
    pagination: { page: p.page, limit: p.limit, total: p.total },
    // #241: block state toward the other participant.
    ...(typeof o.blockedByMe === "boolean" ? { blockedByMe: o.blockedByMe } : {}),
    ...(typeof o.canSend === "boolean" ? { canSend: o.canSend } : {}),
    ...parseRequestFields(o),
    // #241 lot 2: "Seen".
    ...(typeof o.peerLastReadAt === "string" ? { peerLastReadAt: o.peerLastReadAt } : {}),
    // #241 lot 3: older or newer messages outside this window.
    ...(typeof o.hasOlder === "boolean" ? { hasOlder: o.hasOlder } : {}),
    ...(typeof o.hasNewer === "boolean" ? { hasNewer: o.hasNewer } : {}),
  };
}

export function parseCreateMessageResponse(
  data: unknown,
): CreateMessageResponse {
  if (typeof data !== "object" || data === null) {
    throw new Error("Invalid create message: expected object");
  }
  const o = data as Record<string, unknown>;
  if (!isChatMessage(o.item)) {
    throw new Error("Invalid create message: item shape");
  }
  return { item: o.item };
}

export function parseMarkConversationReadResponse(
  data: unknown,
): MarkConversationReadResponse {
  if (typeof data !== "object" || data === null) {
    throw new Error("Invalid mark read: expected object");
  }
  const o = data as Record<string, unknown>;
  if (o.ok !== true || typeof o.lastReadAt !== "string") {
    throw new Error("Invalid mark read: shape");
  }
  return { ok: true, lastReadAt: o.lastReadAt };
}

export type FetchFeedResult =
  | { ok: true; data: FeedResponse }
  | { ok: false; error: string };

export type FetchSubjectsResult =
  | { ok: true; data: SubjectsResponse }
  | { ok: false; error: string };

export type FetchSubjectBySlugResult =
  | { ok: true; data: SubjectDetailResponse }
  | { ok: false; error: string; status?: number };

export type FetchHelpRequestResult =
  | { ok: true; data: HelpRequestDetailResponse }
  | { ok: false; error: string; status?: number };

export type FetchMentorFeedResult =
  | { ok: true; data: MentorFeedResponse }
  | { ok: false; error: string };

export type FetchAuthMeResult =
  | { ok: true; data: AuthMeResponse }
  | { ok: false; error: string; status?: number };

export type FetchPublicUserResult =
  | { ok: true; data: PublicUserResponse }
  | { ok: false; error: string; status?: number };

export type FetchMyListResult =
  | { ok: true; data: MyHelpRequestsResponse }
  | { ok: false; error: string; status?: number };

export type FetchMeBadgesResult =
  | { ok: true; data: MeBadgesResponse }
  | { ok: false; error: string; status?: number };

export type FetchResourcesResult =
  | { ok: true; data: ResourcesListResponse }
  | { ok: false; error: string };

export type FetchResourceResult =
  | { ok: true; data: ResourceDetailResponse }
  | { ok: false; error: string; status?: number };

export type FetchMentorDashboardResult =
  | { ok: true; data: MentorDashboardResponse }
  | { ok: false; error: string; status?: number };

export type FetchAdminDashboardResult =
  | { ok: true; data: AdminDashboardResponse }
  | { ok: false; error: string; status?: number };

export type FetchAdminModerationResult =
  | { ok: true; data: AdminModerationResponse }
  | { ok: false; error: string; status?: number };

export type FetchAdminDenylistPatternsResult =
  | { ok: true; data: AdminDenylistPatternsResponse }
  | { ok: false; error: string; status?: number };

export type FetchAdminUsersResult =
  | { ok: true; data: AdminUsersResponse }
  | { ok: false; error: string; status?: number };

export type FetchAdminSubjectRequestsResult =
  | { ok: true; data: AdminSubjectRequestsResponse }
  | { ok: false; error: string; status?: number };

export type FetchConversationsResult =
  | { ok: true; data: ConversationsListResponse }
  | { ok: false; error: string; status?: number };

export type FetchConversationMessagesResult =
  | { ok: true; data: MessagesListResponse }
  | { ok: false; error: string; status?: number };

export type MessagesPageParams = {
  page?: number;
  limit?: number;
  /** #241 lot 3: open the thread on this message (newest down to it). */
  around?: string;
};

export const MESSAGES_DEFAULT_LIMIT = 50;

function buildMessagesQueryString(params: MessagesPageParams): string {
  const sp = new URLSearchParams();
  if (params.page !== undefined) sp.set("page", String(params.page));
  if (params.limit !== undefined) sp.set("limit", String(params.limit));
  if (params.around !== undefined) sp.set("around", params.around);
  const qs = sp.toString();
  return qs.length > 0 ? `?${qs}` : "";
}

export type ResourcesPageParams = {
  q?: string;
  page?: number;
  limit?: number;
};

export const RESOURCES_DEFAULT_LIMIT = 12;

function buildResourcesQueryString(params: ResourcesPageParams): string {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.page !== undefined) sp.set("page", String(params.page));
  if (params.limit !== undefined) sp.set("limit", String(params.limit));
  const qs = sp.toString();
  return qs.length > 0 ? `?${qs}` : "";
}

function isPublicUserResponse(value: unknown): value is PublicUserResponse {
  if (typeof value !== "object" || value === null) return false;
  const o = value as Record<string, unknown>;
  if (typeof o.profile !== "object" || o.profile === null) return false;
  const profile = o.profile as Record<string, unknown>;
  if (
    typeof profile.id !== "string" ||
    typeof profile.displayName !== "string" ||
    typeof profile.role !== "string"
  ) {
    return false;
  }
  if (o.tab !== "posts" && o.tab !== "responses") return false;
  if (!Array.isArray(o.items)) return false;
  if (typeof o.pagination !== "object" || o.pagination === null) return false;
  const pagination = o.pagination as Record<string, unknown>;
  return (
    typeof pagination.page === "number" &&
    typeof pagination.limit === "number" &&
    typeof pagination.total === "number"
  );
}

export function parsePublicUserResponse(data: unknown): PublicUserResponse {
  if (!isPublicUserResponse(data)) {
    throw new Error("Invalid public user payload");
  }
  if (data.tab === "posts" && !data.items.every(isHelpRequest)) {
    throw new Error("Invalid public user posts");
  }
  if (data.tab === "responses" && !data.items.every(isResponse)) {
    throw new Error("Invalid public user responses");
  }
  return data;
}

export function parseMyHelpRequestsResponse(
  data: unknown,
): MyHelpRequestsResponse {
  if (typeof data !== "object" || data === null) {
    throw new Error("Invalid my list: expected object");
  }
  const o = data as Record<string, unknown>;
  if (!Array.isArray(o.items)) {
    throw new Error("Invalid my list: items must be an array");
  }
  if (!o.items.every(isHelpRequest)) {
    throw new Error("Invalid my list: item shape");
  }
  return { items: o.items };
}

async function fetchJson(url: string, init?: RequestInit): Promise<{
  ok: boolean;
  status: number;
  json: unknown;
  text: string;
}> {
  const res = await fetch(url, init);
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text.length > 0 ? (JSON.parse(text) as unknown) : null;
  } catch {
    json = null;
  }
  return { ok: res.ok, status: res.status, json, text };
}

export async function fetchFeed(
  params?: FeedPageParams,
  /** `withProjects`: the feed page, which mixes them with requests (projects.md, slice 18). */
  options: { withProjects?: boolean } = {},
): Promise<FetchFeedResult> {
  const resolved = params ?? { page: 1, limit: FEED_DEFAULT_LIMIT };
  const query = buildFeedQueryString(resolved, {
    includeWidgets: true,
    withLimit: true,
    ...options,
  });
  const url = `${getApiBaseUrl()}/feed${query}`;
  try {
    const res = await fetch(url, {
      next: { revalidate: 60, tags: [CACHE_TAGS.helpRequests, CACHE_TAGS.projects] },
    });
    if (!res.ok) {
      return {
        ok: false,
        error: `Feed HTTP ${res.status}`,
      };
    }
    const text = await res.text();
    let json: unknown;
    try {
      json = JSON.parse(text) as unknown;
    } catch {
      return { ok: false, error: "Feed response is not JSON" };
    }
    try {
      return { ok: true, data: parseFeedResponse(json) };
    } catch (e) {
      const message = e instanceof Error ? e.message : "Invalid feed payload";
      return { ok: false, error: message };
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Network error";
    return { ok: false, error: message };
  }
}

export async function fetchSubjects(): Promise<FetchSubjectsResult> {
  const url = `${getApiBaseUrl()}/subjects`;
  try {
    const res = await fetch(url, {
      next: { revalidate: 300, tags: [CACHE_TAGS.subjects] },
    });
    if (!res.ok) {
      return {
        ok: false,
        error: `Subjects HTTP ${res.status}`,
      };
    }
    const text = await res.text();
    let json: unknown;
    try {
      json = JSON.parse(text) as unknown;
    } catch {
      return { ok: false, error: "Subjects response is not JSON" };
    }
    try {
      return { ok: true, data: parseSubjectsResponse(json) };
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Invalid subjects payload";
      return { ok: false, error: message };
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Network error";
    return { ok: false, error: message };
  }
}

export async function fetchSubjectBySlug(
  slug: string,
): Promise<FetchSubjectBySlugResult> {
  const url = `${getApiBaseUrl()}/subjects/${encodeURIComponent(slug)}`;
  try {
    const { ok, status, json } = await fetchJson(url, {
      next: { revalidate: 300, tags: [CACHE_TAGS.subjects] },
    });
    if (status === 404) {
      return { ok: false, error: "not_found", status: 404 };
    }
    if (!ok) {
      return { ok: false, error: `Subject HTTP ${status}`, status };
    }
    try {
      return { ok: true, data: parseSubjectDetailResponse(json) };
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Invalid subject detail payload";
      return { ok: false, error: message, status };
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Network error";
    return { ok: false, error: message };
  }
}

export async function fetchHelpRequest(
  id: string,
): Promise<FetchHelpRequestResult> {
  const url = `${getApiBaseUrl()}/help-requests/${encodeURIComponent(id)}`;
  try {
    const { ok, status, json } = await fetchJson(url, {
      next: { revalidate: 60, tags: [CACHE_TAGS.helpRequests] },
    });
    if (status === 404) {
      return { ok: false, error: "not_found", status: 404 };
    }
    if (!ok) {
      const err =
        typeof json === "object" &&
        json !== null &&
        "error" in json &&
        typeof (json as { error: unknown }).error === "string"
          ? (json as { error: string }).error
          : `Detail HTTP ${status}`;
      return { ok: false, error: err, status };
    }
    try {
      return { ok: true, data: parseHelpRequestDetailResponse(json) };
    } catch (e) {
      const message = e instanceof Error ? e.message : "Invalid detail payload";
      return { ok: false, error: message, status };
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Network error";
    return { ok: false, error: message };
  }
}

export async function fetchMentorFeed(
  accessToken: string,
): Promise<FetchMentorFeedResult> {
  const url = `${getApiBaseUrl()}/mentor/feed`;
  try {
    const { ok, status, json } = await fetchJson(url, {
      headers: { authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (status === 401) {
      return { ok: false, error: "unauthorized" };
    }
    if (status === 403) {
      return { ok: false, error: "forbidden" };
    }
    if (!ok) {
      return { ok: false, error: `Mentor feed HTTP ${status}` };
    }
    try {
      return { ok: true, data: parseMentorFeedResponse(json) };
    } catch (e) {
      const message = e instanceof Error ? e.message : "Invalid mentor feed";
      return { ok: false, error: message };
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Network error";
    return { ok: false, error: message };
  }
}

export async function fetchAuthMe(
  accessToken: string,
): Promise<FetchAuthMeResult> {
  const url = `${getApiBaseUrl()}/auth/me`;
  try {
    const { ok, status, json } = await fetchJson(url, {
      headers: { authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (status === 401) {
      return { ok: false, error: "unauthorized", status: 401 };
    }
    if (!ok) {
      return { ok: false, error: `Auth HTTP ${status}`, status };
    }
    try {
      return { ok: true, data: parseAuthMeResponse(json) };
    } catch (e) {
      const message = e instanceof Error ? e.message : "Invalid auth/me";
      return { ok: false, error: message, status };
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Network error";
    return { ok: false, error: message };
  }
}

export async function fetchPublicUser(
  userId: string,
  params?: PublicUserPageParams,
): Promise<FetchPublicUserResult> {
  const query = buildPublicUserQueryString(
    params ?? { tab: "posts", page: 1, limit: PUBLIC_USER_DEFAULT_LIMIT },
  );
  const url = `${getApiBaseUrl()}/users/${encodeURIComponent(userId)}${query}`;
  try {
    const { ok, status, json } = await fetchJson(url, { cache: "no-store" });
    if (status === 404) {
      return { ok: false, error: "not_found", status: 404 };
    }
    if (!ok) {
      const err =
        typeof json === "object" &&
        json !== null &&
        "error" in json &&
        typeof (json as { error: unknown }).error === "string"
          ? (json as { error: string }).error
          : `Public user HTTP ${status}`;
      return { ok: false, error: err, status };
    }
    try {
      return { ok: true, data: parsePublicUserResponse(json) };
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Invalid public user payload";
      return { ok: false, error: message, status };
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Network error";
    return { ok: false, error: message };
  }
}

async function fetchMyList(
  path: "/me/help-requests" | "/me/bookmarks",
  accessToken: string,
): Promise<FetchMyListResult> {
  const url = `${getApiBaseUrl()}${path}`;
  try {
    const { ok, status, json } = await fetchJson(url, {
      headers: { authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (status === 401) {
      return { ok: false, error: "unauthorized", status: 401 };
    }
    if (!ok) {
      const err =
        typeof json === "object" &&
        json !== null &&
        "error" in json &&
        typeof (json as { error: unknown }).error === "string"
          ? (json as { error: string }).error
          : `My list HTTP ${status}`;
      return { ok: false, error: err, status };
    }
    try {
      return { ok: true, data: parseMyHelpRequestsResponse(json) };
    } catch (e) {
      const message = e instanceof Error ? e.message : "Invalid my list payload";
      return { ok: false, error: message, status };
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Network error";
    return { ok: false, error: message };
  }
}

function parseMeBadgesResponse(json: unknown): MeBadgesResponse {
  if (typeof json !== "object" || json === null) {
    throw new Error("Invalid badges payload");
  }
  const { unreadMessages, answeredHelpRequests, ...rest } = json as Record<string, unknown>;
  if (typeof unreadMessages !== "number" || typeof answeredHelpRequests !== "number") {
    throw new Error("Invalid badges payload");
  }
  // An API older than the site does not send the newest counts yet.
  const count = (name: string) => (typeof rest[name] === "number" ? rest[name] : 0);
  return {
    unreadMessages,
    answeredHelpRequests,
    projectInvitations: count("projectInvitations"),
    projectApplications: count("projectApplications"),
    projectAnswers: count("projectAnswers"),
    missionApplications: count("missionApplications"),
    missionDeliverables: count("missionDeliverables"),
    missionAnswers: count("missionAnswers"),
    missionAlerts: count("missionAlerts"),
    missionInvitations: count("missionInvitations"),
    messageRequests: count("messageRequests"),
    connectionRequests: count("connectionRequests"),
    connectionAnswers: count("connectionAnswers"),
  };
}

/** Sidebar counters: COUNT queries server-side instead of full lists. */
export async function fetchMeBadges(
  accessToken: string,
): Promise<FetchMeBadgesResult> {
  const url = `${getApiBaseUrl()}/me/badges`;
  try {
    const { ok, status, json } = await fetchJson(url, {
      headers: { authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (status === 401) {
      return { ok: false, error: "unauthorized", status: 401 };
    }
    if (!ok) {
      return { ok: false, error: `Badges HTTP ${status}`, status };
    }
    try {
      return { ok: true, data: parseMeBadgesResponse(json) };
    } catch (e) {
      const message = e instanceof Error ? e.message : "Invalid badges payload";
      return { ok: false, error: message, status };
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Network error";
    return { ok: false, error: message };
  }
}

export async function fetchMyHelpRequests(
  accessToken: string,
): Promise<FetchMyListResult> {
  return fetchMyList("/me/help-requests", accessToken);
}

export async function fetchMyBookmarks(
  accessToken: string,
): Promise<FetchMyListResult> {
  return fetchMyList("/me/bookmarks", accessToken);
}

export async function fetchResources(
  params?: ResourcesPageParams,
): Promise<FetchResourcesResult> {
  const resolved = params ?? { page: 1, limit: RESOURCES_DEFAULT_LIMIT };
  const query = buildResourcesQueryString(resolved);
  const url = `${getApiBaseUrl()}/resources${query}`;
  try {
    const { ok, status, json } = await fetchJson(url, {
      next: { revalidate: 60, tags: [CACHE_TAGS.resources] },
    });
    if (!ok) {
      return { ok: false, error: `Resources HTTP ${status}` };
    }
    try {
      return { ok: true, data: parseResourcesListResponse(json) };
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Invalid resources payload";
      return { ok: false, error: message };
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Network error";
    return { ok: false, error: message };
  }
}

export async function fetchResource(
  id: string,
  accessToken?: string,
): Promise<FetchResourceResult> {
  const url = `${getApiBaseUrl()}/resources/${encodeURIComponent(id)}`;
  try {
    // Members read it live: authors come back here right after an edit.
    const { ok, status, json } = await fetchJson(
      url,
      accessToken
        ? bearer(accessToken)
        : { next: { revalidate: 60, tags: [CACHE_TAGS.resources] } },
    );
    if (status === 404) {
      return { ok: false, error: "not_found", status: 404 };
    }
    if (!ok) {
      const err =
        typeof json === "object" &&
        json !== null &&
        "error" in json &&
        typeof (json as { error: unknown }).error === "string"
          ? (json as { error: string }).error
          : `Resource HTTP ${status}`;
      return { ok: false, error: err, status };
    }
    try {
      return { ok: true, data: parseResourceDetailResponse(json) };
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Invalid resource payload";
      return { ok: false, error: message, status };
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Network error";
    return { ok: false, error: message };
  }
}

export async function fetchMentorDashboard(
  accessToken: string,
): Promise<FetchMentorDashboardResult> {
  const url = `${getApiBaseUrl()}/mentor/dashboard`;
  try {
    const { ok, status, json } = await fetchJson(url, {
      headers: { authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (status === 401) {
      return { ok: false, error: "unauthorized", status: 401 };
    }
    if (status === 403) {
      return { ok: false, error: "forbidden", status: 403 };
    }
    if (!ok) {
      return { ok: false, error: `Mentor dashboard HTTP ${status}`, status };
    }
    try {
      return { ok: true, data: parseMentorDashboardResponse(json) };
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Invalid mentor dashboard payload";
      return { ok: false, error: message, status };
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Network error";
    return { ok: false, error: message };
  }
}

export async function fetchConversations(
  accessToken: string,
): Promise<FetchConversationsResult> {
  const url = `${getApiBaseUrl()}/conversations`;
  try {
    const { ok, status, json } = await fetchJson(url, {
      headers: { authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (status === 401) {
      return { ok: false, error: "unauthorized", status: 401 };
    }
    if (!ok) {
      return { ok: false, error: `Conversations HTTP ${status}`, status };
    }
    try {
      return { ok: true, data: parseConversationsListResponse(json) };
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Invalid conversations payload";
      return { ok: false, error: message, status };
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Network error";
    return { ok: false, error: message };
  }
}

export async function fetchConversationMessages(
  conversationId: string,
  accessToken: string,
  params?: MessagesPageParams,
): Promise<FetchConversationMessagesResult> {
  const resolved = params ?? { page: 1, limit: MESSAGES_DEFAULT_LIMIT };
  const query = buildMessagesQueryString(resolved);
  const url = `${getApiBaseUrl()}/conversations/${encodeURIComponent(conversationId)}/messages${query}`;
  try {
    const { ok, status, json } = await fetchJson(url, {
      headers: { authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (status === 401) {
      return { ok: false, error: "unauthorized", status: 401 };
    }
    if (status === 403) {
      return { ok: false, error: "forbidden", status: 403 };
    }
    if (!ok) {
      return {
        ok: false,
        error: `Messages HTTP ${status}`,
        status,
      };
    }
    try {
      return { ok: true, data: parseMessagesListResponse(json) };
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Invalid messages payload";
      return { ok: false, error: message, status };
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Network error";
    return { ok: false, error: message };
  }
}

async function fetchAdminEndpoint<T>(
  path: string,
  accessToken: string,
  parse: (json: unknown) => T,
  label: string,
): Promise<
  | { ok: true; data: T }
  | { ok: false; error: string; status?: number }
> {
  const url = `${getApiBaseUrl()}${path}`;
  try {
    const { ok, status, json } = await fetchJson(url, {
      headers: { authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (status === 401) {
      return { ok: false, error: "unauthorized", status: 401 };
    }
    if (status === 403) {
      return { ok: false, error: "forbidden", status: 403 };
    }
    if (!ok) {
      return { ok: false, error: `${label} HTTP ${status}`, status };
    }
    try {
      return { ok: true, data: parse(json) };
    } catch (e) {
      const message =
        e instanceof Error ? e.message : `Invalid ${label.toLowerCase()} payload`;
      return { ok: false, error: message, status };
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Network error";
    return { ok: false, error: message };
  }
}

export async function fetchAdminDashboard(
  accessToken: string,
): Promise<FetchAdminDashboardResult> {
  return fetchAdminEndpoint(
    "/admin/dashboard",
    accessToken,
    parseAdminDashboardResponse,
    "Admin dashboard",
  );
}

function isAdminChatReportUser(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.id === "string" &&
    typeof o.displayName === "string" &&
    typeof o.email === "string"
  );
}

function isAdminChatReport(value: unknown): value is AdminChatReport {
  if (typeof value !== "object" || value === null) return false;
  const o = value as Record<string, unknown>;
  if (
    typeof o.id !== "string" ||
    typeof o.reason !== "string" ||
    typeof o.status !== "string" ||
    typeof o.createdAt !== "string" ||
    // A connection request has no conversation.
    (o.conversationId !== undefined && typeof o.conversationId !== "string") ||
    !isAdminChatReportUser(o.reporter) ||
    !isAdminChatReportUser(o.reportedUser)
  ) {
    return false;
  }
  if (o.connectionRequest !== undefined) {
    const request = o.connectionRequest as Record<string, unknown> | null;
    if (typeof request?.sentAt !== "string" || typeof request.erasedSince !== "boolean") return false;
  }
  if (o.message !== undefined) {
    if (typeof o.message !== "object" || o.message === null) return false;
    const m = o.message as Record<string, unknown>;
    if (typeof m.kind !== "string" || typeof m.createdAt !== "string") return false;
    if (typeof m.deletedSince !== "boolean") return false;
  }
  return true;
}

/** #241: `GET /admin/chat-reports`. */
export function parseAdminChatReportsResponse(data: unknown): AdminChatReportsResponse {
  if (typeof data !== "object" || data === null) {
    throw new Error("Invalid chat reports: expected object");
  }
  const o = data as Record<string, unknown>;
  if (!Array.isArray(o.items) || !o.items.every(isAdminChatReport)) {
    throw new Error("Invalid chat reports: item shape");
  }
  return { items: o.items };
}

export async function fetchAdminChatReports(
  accessToken: string,
  status: "open" | "resolved" | "dismissed" | "all",
) {
  return fetchAdminEndpoint(
    `/admin/chat-reports?status=${encodeURIComponent(status)}`,
    accessToken,
    parseAdminChatReportsResponse,
    "Admin chat reports",
  );
}

function isAdminProjectReport(value: unknown): value is AdminProjectReport {
  if (typeof value !== "object" || value === null) return false;
  const o = value as Record<string, unknown>;
  const project = o.project as Record<string, unknown> | null | undefined;
  const reported = o.reported as Record<string, unknown> | null | undefined;
  return (
    typeof o.id === "string" &&
    typeof o.reason === "string" &&
    typeof o.status === "string" &&
    typeof o.createdAt === "string" &&
    isAdminChatReportUser(o.reporter) &&
    typeof project?.id === "string" &&
    typeof project.title === "string" &&
    typeof project.deleted === "boolean" &&
    isAdminChatReportUser(project.owner) &&
    typeof reported?.title === "string" &&
    typeof reported.summary === "string"
  );
}

/** `GET /admin/project-reports` (projects.md, slice 12). */
export function parseAdminProjectReportsResponse(data: unknown): AdminProjectReportsResponse {
  const items = (data as { items?: unknown } | null)?.items;
  if (!Array.isArray(items) || !items.every(isAdminProjectReport)) {
    throw new Error("Invalid project reports: item shape");
  }
  return { items };
}

export async function fetchAdminProjectReports(
  accessToken: string,
  status: "open" | "resolved" | "dismissed" | "all",
) {
  return fetchAdminEndpoint(
    `/admin/project-reports?status=${encodeURIComponent(status)}`,
    accessToken,
    parseAdminProjectReportsResponse,
    "Admin project reports",
  );
}

export async function fetchAdminModeration(
  accessToken: string,
): Promise<FetchAdminModerationResult> {
  return fetchAdminEndpoint(
    "/admin/moderation",
    accessToken,
    parseAdminModerationResponse,
    "Admin moderation",
  );
}

export async function fetchAdminDenylistPatterns(
  accessToken: string,
): Promise<FetchAdminDenylistPatternsResult> {
  return fetchAdminEndpoint(
    "/admin/denylist-patterns",
    accessToken,
    parseAdminDenylistPatternsResponse,
    "Admin denylist patterns",
  );
}

export async function fetchAdminUsers(
  accessToken: string,
): Promise<FetchAdminUsersResult> {
  return fetchAdminEndpoint(
    "/admin/users",
    accessToken,
    parseAdminUsersResponse,
    "Admin users",
  );
}

export async function fetchAdminSubjectRequests(
  accessToken: string,
): Promise<FetchAdminSubjectRequestsResult> {
  return fetchAdminEndpoint(
    "/admin/subject-requests",
    accessToken,
    parseAdminSubjectRequestsResponse,
    "Admin subject requests",
  );
}

export type FetchJsonResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; status?: number };

async function fetchTypedJson<T>(
  url: string,
  init: RequestInit,
  label: string,
): Promise<FetchJsonResult<T>> {
  try {
    const { ok, status, json } = await fetchJson(url, init);
    if (!ok) {
      const err =
        typeof json === "object" &&
        json !== null &&
        "error" in json &&
        typeof (json as { error: unknown }).error === "string"
          ? (json as { error: string }).error
          : `${label} HTTP ${status}`;
      return { ok: false, error: err, status };
    }
    if (typeof json !== "object" || json === null) {
      return { ok: false, error: `Invalid ${label} payload`, status };
    }
    return { ok: true, data: json as T };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Network error";
    return { ok: false, error: message };
  }
}

/** Open requests that match the member (`GET /me/help-suggestions`). */
export function fetchHelpSuggestions(
  accessToken: string,
  { page, limit }: { page: number; limit: number },
): Promise<FetchJsonResult<HelpSuggestionsResponse>> {
  return fetchTypedJson<HelpSuggestionsResponse>(
    `${getApiBaseUrl()}/me/help-suggestions?page=${page}&limit=${limit}`,
    bearer(accessToken),
    "Help suggestions",
  );
}

/** Active skill catalogue (`GET /skills`). */
export function fetchSkills(): Promise<FetchJsonResult<SkillsResponse>> {
  return fetchTypedJson<SkillsResponse>(
    `${getApiBaseUrl()}/skills`,
    { cache: "no-store" },
    "Skills",
  );
}

/** Active +1s of a user, grouped by skill (`GET /users/:id/certifications`). */
export function fetchUserCertifications(
  userId: string,
): Promise<FetchJsonResult<UserCertificationsResponse>> {
  return fetchTypedJson<UserCertificationsResponse>(
    `${getApiBaseUrl()}/users/${encodeURIComponent(userId)}/certifications`,
    { cache: "no-store" },
    "Certifications",
  );
}

/** Vote counts of a published resource and the viewer's own vote. */
export function fetchResourceVotes(
  resourceId: string,
  accessToken?: string,
): Promise<FetchJsonResult<ResourceVotesResponse>> {
  return fetchTypedJson<ResourceVotesResponse>(
    `${getApiBaseUrl()}/resources/${encodeURIComponent(resourceId)}/votes`,
    {
      ...(accessToken ? { headers: { authorization: `Bearer ${accessToken}` } } : {}),
      cache: "no-store",
    },
    "Resource votes",
  );
}

/** Votes on a user's published resources (`GET /users/:id/resource-score`). */
export function fetchUserResourceScore(
  userId: string,
): Promise<FetchJsonResult<UserResourceScoreResponse>> {
  return fetchTypedJson<UserResourceScoreResponse>(
    `${getApiBaseUrl()}/users/${encodeURIComponent(userId)}/resource-score`,
    { cache: "no-store" },
    "Resource score",
  );
}

/** Whether the signed-in viewer may give this user a +1. */
export function fetchCertificationEligibility(
  userId: string,
  accessToken: string,
): Promise<FetchJsonResult<CertificationEligibilityResponse>> {
  return fetchTypedJson<CertificationEligibilityResponse>(
    `${getApiBaseUrl()}/users/${encodeURIComponent(userId)}/certifications/eligibility`,
    {
      headers: { authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    },
    "Certification eligibility",
  );
}

function bearer(accessToken: string): RequestInit {
  return {
    headers: { authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  };
}

/**
 * The site and the API deploy separately, as for projects below: before slice 2
 * the API says nothing about applications, and the status alone decides.
 */
function withMissionDefaults(mission: Mission): Mission {
  return {
    ...mission,
    applicationsOpen: mission.applicationsOpen ?? mission.status === "open",
  };
}

/** Missions list (`GET /missions`), with the query already built by the caller. */
export async function fetchMissions(
  accessToken: string,
  query: string,
): Promise<FetchJsonResult<MissionsResponse>> {
  const result = await fetchTypedJson<MissionsResponse>(
    `${getApiBaseUrl()}/missions${query}`,
    bearer(accessToken),
    "Missions",
  );
  return mapData(result, (data) => ({ items: data.items.map(withMissionDefaults) }));
}

/** Public (missions.md, slice 3). A session adds the viewer's own application. */
export async function fetchMission(
  id: string,
  accessToken?: string,
): Promise<FetchJsonResult<MissionResponse>> {
  const result = await fetchTypedJson<MissionResponse>(
    `${getApiBaseUrl()}/missions/${encodeURIComponent(id)}`,
    accessToken ? bearer(accessToken) : { cache: "no-store" },
    "Mission",
  );
  return mapData(result, (data) => ({ item: withMissionDefaults(data.item) }));
}

/** Skills the member has an alert for (`GET /me/mission-alerts`). */
export function fetchMissionAlerts(
  accessToken: string,
): Promise<FetchJsonResult<MissionAlertsResponse>> {
  return fetchTypedJson<MissionAlertsResponse>(
    `${getApiBaseUrl()}/me/mission-alerts`,
    bearer(accessToken),
    "Mission alerts",
  );
}

/** For the author: invitations of their mission, and people they can invite. */
export function fetchMissionInvitations(
  id: string,
  accessToken: string,
): Promise<FetchJsonResult<MissionInvitationsResponse>> {
  return fetchTypedJson<MissionInvitationsResponse>(
    `${getApiBaseUrl()}/missions/${encodeURIComponent(id)}/invitations`,
    bearer(accessToken),
    "Mission invitations",
  );
}

/** Invitations the viewer can still accept (`GET /me/mission-invitations`). */
export function fetchMyMissionInvitations(
  accessToken: string,
): Promise<FetchJsonResult<MyMissionInvitationsResponse>> {
  return fetchTypedJson<MyMissionInvitationsResponse>(
    `${getApiBaseUrl()}/me/mission-invitations`,
    bearer(accessToken),
    "My mission invitations",
  );
}

/** Dashboard board of a mission author (`GET /me/missions`). */
export function fetchMyMissions(
  accessToken: string,
): Promise<FetchJsonResult<MyMissionsResponse>> {
  return fetchTypedJson<MyMissionsResponse>(
    `${getApiBaseUrl()}/me/missions`,
    bearer(accessToken),
    "My missions",
  );
}

export function fetchMyMissionApplications(
  accessToken: string,
): Promise<FetchJsonResult<MyMissionApplicationsResponse>> {
  return fetchTypedJson<MyMissionApplicationsResponse>(
    `${getApiBaseUrl()}/me/mission-applications`,
    bearer(accessToken),
    "My mission applications",
  );
}

/** Missions a member posted, and what they have done (`GET /users/:id/missions`, public). */
export function fetchUserMissions(userId: string): Promise<FetchJsonResult<UserMissionsResponse>> {
  return fetchTypedJson<UserMissionsResponse>(
    `${getApiBaseUrl()}/users/${encodeURIComponent(userId)}/missions`,
    { cache: "no-store" },
    "User missions",
  );
}

/** Experience certifications of a profile (`GET /users/:id/experiences`, public). */
export function fetchUserExperiences(
  userId: string,
): Promise<FetchJsonResult<UserExperiencesResponse>> {
  return fetchTypedJson<UserExperiencesResponse>(
    `${getApiBaseUrl()}/users/${encodeURIComponent(userId)}/experiences`,
    { cache: "no-store" },
    "Experiences",
  );
}

/**
 * The site and the API deploy separately: for a few minutes the site can read
 * an API that does not send the newest lists yet. Missing ones read as empty.
 */
function withProjectDefaults(project: Project): Project {
  return {
    ...project,
    skills: project.skills ?? [],
    contributors: project.contributors ?? [],
    newContributors: project.newContributors ?? [],
    openSpots: project.openSpots ?? [],
    skillVouches: project.skillVouches ?? [],
  };
}

function mapData<T>(result: FetchJsonResult<T>, change: (data: T) => T): FetchJsonResult<T> {
  return result.ok ? { ...result, data: change(result.data) } : result;
}

/** Project page (`GET /projects/:id`, Docs/product/projects.md). */
export async function fetchProject(
  id: string,
  /** Optional: the page is public (projects.md, slice 5); a token adds viewer fields. */
  accessToken?: string,
): Promise<FetchJsonResult<ProjectResponse>> {
  const result = await fetchTypedJson<ProjectResponse>(
    `${getApiBaseUrl()}/projects/${encodeURIComponent(id)}`,
    accessToken ? bearer(accessToken) : { cache: "no-store" },
    "Project",
  );
  return mapData(result, (data) => ({ ...data, item: withProjectDefaults(data.item) }));
}

/**
 * Whether the sign-up page can offer Google (`GET /auth/google/config`). No
 * answer means no: the button would lead to an error page.
 */
export async function isGoogleSignInEnabled(): Promise<boolean> {
  const result = await fetchTypedJson<GoogleConfigResponse>(
    `${getApiBaseUrl()}/auth/google/config`,
    { cache: "no-store" },
    "Google config",
  );
  return result.ok && result.data.configured === true;
}

/** Whether the project form can offer the AI help (`GET /projects/suggestions`, slice 20). */
export async function canSuggestProject(accessToken: string): Promise<boolean> {
  const result = await fetchTypedJson<ProjectSuggestionsAvailabilityResponse>(
    `${getApiBaseUrl()}/projects/suggestions`,
    bearer(accessToken),
    "Project suggestions",
  );
  return result.ok && result.data.available === true;
}

/** Write, report or unblock from a profile (`GET /users/:id/contact`, connections.md slice 2). */
export function fetchUserContact(
  userId: string,
  accessToken: string,
): Promise<FetchJsonResult<UserContactResponse>> {
  return fetchTypedJson<UserContactResponse>(
    `${getApiBaseUrl()}/users/${encodeURIComponent(userId)}/contact`,
    bearer(accessToken),
    "Contact",
  );
}

/** Where the viewer and a member stand (`GET /users/:id/connection`, connections.md slice 3). */
export function fetchUserConnection(
  userId: string,
  accessToken: string,
): Promise<FetchJsonResult<UserConnectionResponse>> {
  return fetchTypedJson<UserConnectionResponse>(
    `${getApiBaseUrl()}/users/${encodeURIComponent(userId)}/connection`,
    bearer(accessToken),
    "Connection",
  );
}

/** The crew of a member, for someone in it (`GET /users/:id/connections`, slice 4). */
export function fetchUserCrew(
  userId: string,
  accessToken: string,
  page: number,
): Promise<FetchJsonResult<UserConnectionsResponse>> {
  return fetchTypedJson<UserConnectionsResponse>(
    `${getApiBaseUrl()}/users/${encodeURIComponent(userId)}/connections?page=${page}`,
    bearer(accessToken),
    "Crew",
  );
}

/** The viewer's crew, or their requests (`GET /me/connections`, connections.md slice 3). */
export function fetchMyConnections<S extends MyConnectionsState>(
  accessToken: string,
  state: S,
  page: number,
): Promise<FetchJsonResult<MyConnectionsResponse<S>>> {
  return fetchTypedJson<MyConnectionsResponse<S>>(
    `${getApiBaseUrl()}/me/connections?state=${state}&page=${page}`,
    bearer(accessToken),
    "Connections",
  );
}

/** Members by name or skill (`GET /users`, member-search.md): 429 after 30 searches in a minute. */
export function fetchMemberSearch(
  accessToken: string,
  params: MemberSearchParams,
): Promise<FetchJsonResult<MemberSearchResponse>> {
  return fetchTypedJson<MemberSearchResponse>(
    `${getApiBaseUrl()}/users${buildMemberSearchQuery(params)}`,
    bearer(accessToken),
    "Member search",
  );
}

/** Members the viewer blocked (`GET /me/blocks`, connections.md slice 2). */
export function fetchMyBlocks(accessToken: string): Promise<FetchJsonResult<MyBlocksResponse>> {
  return fetchTypedJson<MyBlocksResponse>(
    `${getApiBaseUrl()}/me/blocks`,
    bearer(accessToken),
    "Blocked members",
  );
}

/** Team page (`GET /projects/:id/contributors`, slice 9): owner or admin, 403 otherwise. */
export function fetchProjectTeam(
  id: string,
  accessToken: string,
): Promise<FetchJsonResult<ProjectTeamResponse>> {
  return fetchTypedJson<ProjectTeamResponse>(
    `${getApiBaseUrl()}/projects/${encodeURIComponent(id)}/contributors`,
    bearer(accessToken),
    "Project team",
  );
}

/** Invitations waiting for the viewer's answer (`GET /me/project-invitations`, slice 9). */
export async function fetchProjectInvitations(
  accessToken: string,
): Promise<FetchJsonResult<ProjectInvitationsResponse>> {
  const result = await fetchTypedJson<ProjectInvitationsResponse>(
    `${getApiBaseUrl()}/me/project-invitations`,
    bearer(accessToken),
    "Project invitations",
  );
  return mapData(result, (data) => ({
    ...data,
    items: data.items.map((item) => ({
      ...item,
      project: { ...item.project, skills: item.project.skills ?? [] },
    })),
  }));
}

/** Spots with who applied to them (`GET /projects/:id/applications`, slice 16): owner only. */
export function fetchProjectSpots(
  id: string,
  accessToken: string,
): Promise<FetchJsonResult<ProjectSpotsResponse>> {
  return fetchTypedJson<ProjectSpotsResponse>(
    `${getApiBaseUrl()}/projects/${encodeURIComponent(id)}/applications`,
    bearer(accessToken),
    "Project spots",
  );
}

/** The viewer's applications to spots (`GET /me/project-applications`, slice 16). */
export function fetchMyProjectApplications(
  accessToken: string,
): Promise<FetchJsonResult<MyProjectApplicationsResponse>> {
  return fetchTypedJson<MyProjectApplicationsResponse>(
    `${getApiBaseUrl()}/me/project-applications`,
    bearer(accessToken),
    "My project applications",
  );
}

/** Projects hub (`GET /projects`, slice 6). `query` starts with `?` or is empty. */
export async function fetchProjects(
  accessToken: string,
  query: string,
): Promise<FetchJsonResult<ProjectsResponse>> {
  const result = await fetchTypedJson<ProjectsResponse>(
    `${getApiBaseUrl()}/projects${query}`,
    bearer(accessToken),
    "Projects",
  );
  return mapData(result, (data) => ({ ...data, items: data.items.map(withProjectDefaults) }));
}

/** "Recognised through their projects" (`GET /users/:id/project-skill-vouches`, slice 7). */
export function fetchUserProjectSkillVouches(
  userId: string,
): Promise<FetchJsonResult<UserProjectSkillVouchesResponse>> {
  return fetchTypedJson<UserProjectSkillVouchesResponse>(
    `${getApiBaseUrl()}/users/${encodeURIComponent(userId)}/project-skill-vouches`,
    { cache: "no-store" },
    "Project skill vouches",
  );
}

/**
 * Profile "Projects" card (`GET /users/:id/projects`). With the member's own
 * token, also those they joined and wait to be credited for (slice 16).
 */
export async function fetchUserProjects(
  userId: string,
  accessToken?: string,
): Promise<FetchJsonResult<UserProjectsResponse>> {
  const result = await fetchTypedJson<UserProjectsResponse>(
    `${getApiBaseUrl()}/users/${encodeURIComponent(userId)}/projects`,
    accessToken ? bearer(accessToken) : { cache: "no-store" },
    "Projects",
  );
  return mapData(result, (data) => ({ ...data, items: data.items.map(withProjectDefaults) }));
}
