import type {
  DenylistPattern,
  HelpRequest,
  HelpRequestProject,
  Resource,
  ResourceStatus,
  Response,
  Subject,
  SubjectRequest,
  SubjectRequestStatus,
  SubjectSummary,
} from "@allaboard/types";
import type { AuthorProfile } from "../services/user-profile.js";
import type {
  denylistPatterns,
  helpRequests,
  resources,
  responses,
  subjectRequests,
  subjects,
} from "../db/schema.js";

type HelpRequestRow = typeof helpRequests.$inferSelect;
type ResponseRow = typeof responses.$inferSelect;
type SubjectRow = typeof subjects.$inferSelect;

/**
 * Public `authorId` of a help request or response. `author_id` is text: an old
 * row without a known account keeps an email or a short name (`bob`), see
 * migration 0049. Known authors get their id; an address is never published.
 */
function publicAuthorId(authorId: string, author?: AuthorProfile): string {
  return author?.id ?? authorId.split("@")[0]!;
}

export function rowToSubjectSummary(row: SubjectRow): SubjectSummary {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    icon: row.icon,
    accentColor: row.accentColor,
  };
}

export function rowToSubject(row: SubjectRow): Subject {
  return {
    ...rowToSubjectSummary(row),
    postsCount: row.postsCount,
    ...(row.description ? { description: row.description } : {}),
  };
}

export function rowToHelpRequest(
  row: HelpRequestRow,
  subject?: SubjectRow | null,
  author?: AuthorProfile,
  project?: HelpRequestProject,
): HelpRequest {
  const tags = row.tags?.length ? row.tags : undefined;
  const item: HelpRequest = {
    id: row.id,
    title: row.title,
    authorId: publicAuthorId(row.authorId, author),
    createdAt: row.createdAt.toISOString(),
    ...(tags ? { tags } : {}),
  };

  if (author) {
    item.authorProfileId = author.id;
    item.authorDisplayName = author.displayName;
  }

  if (row.body.trim()) item.body = row.body;
  if (row.codeSnippet) item.codeSnippet = row.codeSnippet;
  if (row.codeLanguage && row.codeLanguage !== "plaintext") {
    item.codeLanguage = row.codeLanguage;
  }
  if (row.urgent) item.urgent = true;
  if (row.status !== "open") item.status = row.status;
  if (row.mentorHelpRequested) item.mentorHelpRequested = true;
  if (row.subjectId) item.subjectId = row.subjectId;
  if (subject) item.subject = rowToSubjectSummary(subject);
  if (row.educationLevel) item.educationLevel = row.educationLevel;
  if (row.aiSummary) item.aiSummary = row.aiSummary;
  if (row.likesCount > 0) item.likesCount = row.likesCount;
  if (row.responsesCount > 0) item.responsesCount = row.responsesCount;
  if (row.bookmarksCount > 0) item.bookmarksCount = row.bookmarksCount;
  if (row.updatedAt.getTime() !== row.createdAt.getTime()) {
    item.updatedAt = row.updatedAt.toISOString();
  }
  if (row.flaggedForModeration) item.flaggedForModeration = true;
  if (row.deletedAt) item.deletedAt = row.deletedAt.toISOString();
  if (project) item.project = project;

  return item;
}

type DenylistPatternRow = typeof denylistPatterns.$inferSelect;

export function rowToDenylistPattern(row: DenylistPatternRow): DenylistPattern {
  return {
    id: row.id,
    label: row.label,
    pattern: row.pattern,
    active: row.active,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

type ResourceRow = typeof resources.$inferSelect;
type SubjectRequestRow = typeof subjectRequests.$inferSelect;

export function rowToResource(
  row: ResourceRow,
  subject?: SubjectRow | null,
  authorDisplayName?: string,
  tags: string[] = [],
): Resource {
  const item: Resource = {
    id: row.id,
    title: row.title,
    body: row.body,
    authorId: row.userId,
    status: row.status as ResourceStatus,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
  if (authorDisplayName) item.authorDisplayName = authorDisplayName;
  if (row.subjectId) item.subjectId = row.subjectId;
  if (subject) item.subject = rowToSubjectSummary(subject);
  if (tags.length > 0) item.tags = tags;
  return item;
}

export function rowToSubjectRequest(row: SubjectRequestRow): SubjectRequest {
  const item: SubjectRequest = {
    id: row.id,
    name: row.name,
    status: row.status as SubjectRequestStatus,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
  if (row.description?.trim()) item.description = row.description.trim();
  return item;
}

export function rowToResponse(
  row: ResponseRow,
  author?: AuthorProfile,
): Response {
  const item: Response = {
    id: row.id,
    helpRequestId: row.helpRequestId,
    body: row.body,
    authorId: publicAuthorId(row.authorId, author),
    createdAt: row.createdAt.toISOString(),
  };
  if (author) {
    item.authorProfileId = author.id;
    item.authorDisplayName = author.displayName;
  }
  if (row.codeSnippet) item.codeSnippet = row.codeSnippet;
  if (row.codeLanguage) item.codeLanguage = row.codeLanguage;
  if (row.flaggedForModeration) item.flaggedForModeration = true;
  return item;
}
