import { z } from "zod";
import type { FeedState, FeedType } from "@allaboard/types";
import {
  AVATAR_MAX_BASE64_LENGTH,
  AVATAR_MIME_TYPES,
} from "../services/avatar-upload-rules.js";
import { CONNECTION_NOTE_MAX } from "./connections.js";

export const createHelpRequestBodySchema = z.object({
  title: z.string().min(1).max(500),
  tags: z.array(z.string().max(64)).max(32).optional(),
  body: z.string().max(50_000).optional(),
  codeSnippet: z.string().max(50_000).optional(),
  codeLanguage: z.string().max(64).optional(),
  subjectId: z.string().uuid().optional(),
  urgent: z.boolean().optional(),
  educationLevel: z.string().max(64).optional(),
  projectId: z.string().uuid().optional(),
});

export const updateHelpRequestBodySchema = z
  .object({
    title: z.string().min(1).max(500).optional(),
    body: z.string().max(50_000).optional(),
    codeSnippet: z.string().max(50_000).nullable().optional(),
    codeLanguage: z.string().max(64).optional(),
    tags: z.array(z.string().max(64)).max(32).optional(),
    subjectId: z.string().uuid().nullable().optional(),
    urgent: z.boolean().optional(),
    status: z.enum(["open", "resolved"]).optional(),
    educationLevel: z.string().max(64).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "at_least_one_field",
  });

export const createResponseBodySchema = z.object({
  body: z.string().min(1).max(10_000),
  codeSnippet: z.string().max(50_000).optional(),
  codeLanguage: z.string().max(64).optional(),
});

export const setHelpfulResponseBodySchema = z.object({ responseId: z.string().uuid() });

export const updateResponseBodySchema = z
  .object({
    body: z.string().min(1).max(10_000).optional(),
    codeSnippet: z.string().max(50_000).nullable().optional(),
    codeLanguage: z.string().max(64).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "at_least_one_field",
  });

export type FeedQueryParams = {
  /** `requests` unless asked otherwise, and whenever a subject or a tag is on (slice 18). */
  type: FeedType;
  page: number;
  limit: number;
  offset: number;
  subjectSlug?: string;
  tag?: string;
  /** Belongs to requests, as a subject and a tag. */
  state?: FeedState;
  q?: string;
  includeWidgets: boolean;
};

const FEED_STATES: readonly FeedState[] = ["open", "unanswered", "urgent", "resolved"];

export const updateUserMeBodySchema = z
  .object({
    fullName: z.string().min(1).max(200).optional(),
    headline: z.string().max(200).nullable().optional(),
    bio: z.string().max(5000).nullable().optional(),
    avatarUrl: z.string().url().max(2000).nullable().optional(),
    educationLevel: z.string().max(64).nullable().optional(),
    notifyOnComment: z.boolean().optional(),
    notifyOnMessage: z.boolean().optional(),
    notifyOnMission: z.boolean().optional(),
    contactPolicy: z.enum(["everyone", "shared_context", "nobody"]).optional(),
    connectionsVisibility: z.enum(["only_me", "connections"]).optional(),
    searchable: z.boolean().optional(),
    subjectIds: z.array(z.string().uuid()).max(32).optional(),
    certificationTags: z.array(z.string().max(64)).max(32).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "at_least_one_field",
  });

export const uploadAvatarBodySchema = z.object({
  imageBase64: z.string().min(1).max(AVATAR_MAX_BASE64_LENGTH),
  mimeType: z.enum(AVATAR_MIME_TYPES),
});

export type PublicUserTab = "posts" | "responses";

export type PublicUserQueryParams = {
  tab: PublicUserTab;
  page: number;
  limit: number;
  offset: number;
};

export const createResourceBodySchema = z.object({
  title: z.string().min(1).max(200),
  body: z.string().min(1).max(50_000),
  subjectId: z.string().uuid(),
  tags: z.array(z.string().max(64)).max(32).optional(),
});

export const updateResourceBodySchema = z
  .object({
    title: z.string().min(1).max(200).optional(),
    body: z.string().min(1).max(50_000).optional(),
    subjectId: z.string().uuid().nullable().optional(),
    tags: z.array(z.string().max(64)).max(32).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "at_least_one_field",
  });

export const createSubjectRequestBodySchema = z.object({
  name: z.string().min(2).max(60),
  description: z.string().max(500).optional(),
});

export const createDenylistPatternBodySchema = z.object({
  label: z.string().min(1).max(120),
  pattern: z.string().min(1).max(500),
  active: z.boolean().optional(),
});

export const promoteAdminBodySchema = z.object({
  admin: z.boolean(),
});

export const adminSubjectRequestPatchSchema = z.object({
  status: z.enum(["pending", "approved", "rejected"]),
});

export const suggestTagsBodySchema = z.object({
  title: z.string().max(500).optional(),
  body: z.string().max(50_000).optional(),
});

export const createConversationBodySchema = z.object({
  recipientId: z.string().uuid(),
  helpRequestId: z.string().uuid().optional(),
});

/** connections.md, slice 1: the recipient's answer to a message request. */
export const updateConversationRequestBodySchema = z
  .object({ status: z.enum(["accepted", "ignored"]) })
  .strict();

export const createMessageBodySchema = z.object({
  body: z.string().min(1).max(10_000),
  /** #241 lot 2: reply to a message of the same conversation. */
  replyToMessageId: z.string().uuid().optional(),
});

export const messageKindSchema = z.enum(["text", "audio", "video", "image", "file"]);

export const attachmentSourceSchema = z.enum(["microphone", "camera", "screen", "upload"]);

export type MessagesListQueryParams = {
  page: number;
  limit: number;
  offset: number;
};

export function parseMessagesListQuery(
  query: Record<string, unknown>,
): MessagesListQueryParams {
  const page = Math.max(1, Number.parseInt(String(query.page ?? "1"), 10) || 1);
  const limit = Math.min(
    100,
    Math.max(1, Number.parseInt(String(query.limit ?? "50"), 10) || 50),
  );
  return {
    page,
    limit,
    offset: (page - 1) * limit,
  };
}

export type ResourcesListQueryParams = {
  q?: string;
  page: number;
  limit: number;
  offset: number;
};

export function parseResourcesListQuery(
  query: Record<string, unknown>,
): ResourcesListQueryParams {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 12));
  const q =
    typeof query.q === "string" && query.q.trim().length > 0
      ? query.q.trim()
      : undefined;
  return {
    q,
    page,
    limit,
    offset: (page - 1) * limit,
  };
}

export function parsePublicUserQuery(
  query: Record<string, unknown>,
): PublicUserQueryParams {
  const tabRaw = String(query.tab ?? "posts").toLowerCase();
  const tab: PublicUserTab = tabRaw === "responses" ? "responses" : "posts";
  const page = Math.max(1, Number.parseInt(String(query.page ?? "1"), 10) || 1);
  const limit = Math.min(
    50,
    Math.max(1, Number.parseInt(String(query.limit ?? "20"), 10) || 20),
  );
  return {
    tab,
    page,
    limit,
    offset: (page - 1) * limit,
  };
}

/** 15 per page, 50 at most: a member reads a few, not a catalogue. */
export function parseHelpSuggestionsQuery(query: Record<string, unknown>) {
  const number = (value: unknown, fallback: number) =>
    Math.max(1, Number.parseInt(String(value ?? fallback), 10) || fallback);
  const page = number(query.page, 1);
  const limit = Math.min(50, number(query.limit, 15));
  return { page, limit, offset: (page - 1) * limit };
}

export function parseFeedQuery(query: Record<string, unknown>): FeedQueryParams {
  const page = Math.max(1, Number.parseInt(String(query.page ?? "1"), 10) || 1);
  const limit = Math.min(
    100,
    Math.max(1, Number.parseInt(String(query.limit ?? "100"), 10) || 100),
  );
  const includeRaw = String(query.include ?? "");
  const text = (value: unknown) =>
    typeof value === "string" && value.trim() ? value.trim() : undefined;
  const subjectSlug = text(query.subject)?.toLowerCase();
  const tag = text(query.tag)?.toLowerCase();
  const state = FEED_STATES.find((one) => one === text(query.state)?.toLowerCase());
  const mixed = !subjectSlug && !tag && !state && (query.type === "all" || query.type === "projects");
  const includeWidgets =
    includeRaw === "widgets" || includeRaw.split(",").includes("widgets");

  return {
    page,
    limit,
    offset: (page - 1) * limit,
    type: mixed ? (query.type as FeedType) : "requests",
    subjectSlug,
    tag,
    ...(state ? { state } : {}),
    q: text(query.q),
    includeWidgets,
  };
}

export const CERTIFICATION_COMMENT_MAX = 280;

export const createCertificationBodySchema = z.object({
  skillId: z.string().uuid(),
  comment: z.string().max(CERTIFICATION_COMMENT_MAX).optional(),
});

/** Same limit and moderation as skill +1 comments (resource-votes.md, Rules). */
export const RESOURCE_VOTE_COMMENT_MAX = 280;

export const castResourceVoteBodySchema = z
  .object({
    value: z.union([z.literal(1), z.literal(-1)]),
    reason: z
      .enum(["outdated", "incorrect", "off_topic", "low_quality"])
      .optional(),
    comment: z.string().max(RESOURCE_VOTE_COMMENT_MAX).optional(),
  })
  .refine((body) => (body.value === -1) === (body.reason !== undefined), {
    message: "reason is required on -1 and rejected on +1",
  });

export const createSkillBodySchema = z.object({
  slug: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  label: z.string().trim().min(1).max(80),
});

export const updateSkillBodySchema = z.object({
  active: z.boolean(),
});

// --- Missions (#193, ADR 0010) ---

export const MISSION_TITLE_MAX = 160;
export const MISSION_DESCRIPTION_MAX = 10_000;
export const MISSION_COMPENSATION_MAX = 200;
/** A city, or the time needed (slice 9). */
export const MISSION_DETAIL_MAX = 100;
export const MISSION_APPLICATION_MESSAGE_MAX = 2_000;
export const MISSION_PLACES_MAX = 500;

/** `https://github.com/<owner>/<repo>`, optional trailing slash or `.git`. */
export const GITHUB_REPO_URL_RE =
  /^https:\/\/github\.com\/[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}?(?:\.git)?\/?$/;

const githubRepoUrlSchema = z
  .string()
  .trim()
  .max(300)
  .regex(GITHUB_REPO_URL_RE);

/** Any https link: pull request, repository, demo. */
export const httpsUrlSchema = z
  .string()
  .trim()
  .max(500)
  .url()
  .refine((value) => value.startsWith("https://"), { message: "https_only" });

const optionalText = (max: number) =>
  z.string().trim().max(max).nullable().optional();

const optionalDate = z.string().datetime({ offset: true }).nullable().optional();

const missionFields = {
  kind: z.enum(["personal_project", "freelance", "hackathon"]),
  title: z.string().trim().min(3).max(MISSION_TITLE_MAX),
  description: z.string().trim().min(10).max(MISSION_DESCRIPTION_MAX),
  githubRepoUrl: githubRepoUrlSchema.nullable().optional(),
  compensation: optionalText(MISSION_COMPENSATION_MAX),
  places: z.number().int().min(1).max(MISSION_PLACES_MAX).optional(),
  startsAt: optionalDate,
  endsAt: optionalDate,
  workMode: z.enum(["remote", "on_site", "hybrid"]).optional(),
  city: optionalText(MISSION_DETAIL_MAX),
  workload: optionalText(MISSION_DETAIL_MAX),
  applyBy: optionalDate,
  skillIds: z.array(z.string().uuid()).max(10).optional(),
};

function datesInOrder(body: { startsAt?: string | null; endsAt?: string | null }) {
  if (!body.startsAt || !body.endsAt) return true;
  return new Date(body.endsAt) >= new Date(body.startsAt);
}

export const createMissionBodySchema = z
  .object(missionFields)
  .refine(datesInOrder, { message: "ends_before_start" });

export const updateMissionBodySchema = z
  .object({
    ...missionFields,
    kind: missionFields.kind.optional(),
    title: missionFields.title.optional(),
    description: missionFields.description.optional(),
    status: z.enum(["open", "in_progress", "completed", "cancelled"]).optional(),
  })
  .refine(datesInOrder, { message: "ends_before_start" });

export const createMissionApplicationBodySchema = z.object({
  message: z.string().trim().min(1).max(MISSION_APPLICATION_MESSAGE_MAX),
});

export const createMissionInvitationBodySchema = z.object({ userId: z.string().uuid() });

export const answerMissionInvitationBodySchema = z.object({
  status: z.enum(["accepted", "declined"]),
});

export const missionApplicationDecisionBodySchema = z.object({
  decision: z.enum(["accepted", "rejected"]),
});

export const updateMissionApplicationBodySchema = z.object({
  deliverableUrl: httpsUrlSchema.nullable(),
});

export const validateMissionApplicationBodySchema = z.object({
  comment: z.string().max(CERTIFICATION_COMMENT_MAX).optional(),
});

// --- Projects (Docs/product/projects.md) ---

export const PROJECT_TITLE_MAX = 120;
export const PROJECT_SUMMARY_MAX = 280;
export const PROJECT_BODY_MAX = 20_000;
export const PROJECT_COVER_ALT_MAX = 140;

const projectFields = {
  title: z.string().trim().min(3).max(PROJECT_TITLE_MAX),
  summary: z.string().trim().min(10).max(PROJECT_SUMMARY_MAX),
  bodyMarkdown: optionalText(PROJECT_BODY_MAX),
  githubRepoUrl: githubRepoUrlSchema.nullable().optional(),
  /** Checked by `parseDemoUrl`, which answers `invalid_demo_url`. */
  demoUrl: z.string().nullable().optional(),
  coverAlt: optionalText(PROJECT_COVER_ALT_MAX),
  skillIds: z.array(z.string().uuid()).max(10).optional(),
  /** The body comes from the GitHub README import: sets `readme_imported_at`. */
  readmeImported: z.boolean().optional(),
};

export const createProjectBodySchema = z.object(projectFields);

export const updateProjectBodySchema = z.object({
  ...projectFields,
  title: projectFields.title.optional(),
  summary: projectFields.summary.optional(),
});

/** `PUT /projects/:id/vote`: skills the voter vouches for (slice 7), team to include (slice 10). */
export const projectVoteBodySchema = z
  .object({
    skillIds: z.array(z.string().uuid()).max(10).optional(),
    includeTeam: z.literal(true).optional(),
  })
  .strict();

/** `GET /projects`: hub list (projects.md, slice 6). */
export const projectsListQuerySchema = z.object({
  sort: z.enum(["recent", "top"]).default("recent"),
  skill: z.string().trim().min(1).max(100).optional(),
  /** Only projects looking for help (slice 8). */
  help: z.literal("1").optional(),
  /** Only projects with an open spot; `skill` is then one its spots want (slice 17). */
  spots: z.literal("1").optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});

/** `POST /projects/:id/contributors` */
export const inviteContributorBodySchema = z.object({ userId: z.string().uuid() }).strict();

/** `PATCH /projects/:id/contributors/me` */
export const updateMyContributionBodySchema = z
  .object({
    status: z.enum(["accepted", "declined", "left"]).optional(),
    skillIds: z.array(z.string().uuid()).max(10).optional(),
  })
  .strict()
  // Skills go with an acceptance, or alone; never with a refusal or a departure.
  .refine((body) =>
    body.skillIds ? !body.status || body.status === "accepted" : Boolean(body.status),
  );

/** `PATCH /projects/:id/contributors/:userId` (slice 16) */
export const confirmContributorBodySchema = z.object({ confirmed: z.literal(true) }).strict();

const projectSpotFields = {
  title: z.string().trim().min(3).max(80),
  description: z.string().trim().min(10).max(500),
  skillIds: z.array(z.string().uuid()).max(5).optional(),
};

/** `POST /projects/:id/spots` (slice 16) */
export const createProjectSpotBodySchema = z.object(projectSpotFields).strict();

/** `PATCH /projects/:id/spots/:spotId`: the fields, or the status alone. */
export const updateProjectSpotBodySchema = z.union([
  z.object({ status: z.enum(["open", "closed"]) }).strict(),
  z.object(projectSpotFields).partial().strict(),
]);

/** `PUT /projects/:id/spots/:spotId/application` */
export const applyToProjectSpotBodySchema = z
  .object({ message: z.string().trim().min(10).max(500) })
  .strict();

/** `POST /users/:id/connection`. An empty note is no note. */
export const createConnectionBodySchema = z
  .object({
    note: z
      .string()
      .trim()
      .max(CONNECTION_NOTE_MAX)
      .optional()
      .transform((note) => note || undefined),
  })
  .strict();

/** `PATCH /users/:id/connection` */
export const updateConnectionBodySchema = z
  .object({ status: z.enum(["accepted", "ignored"]) })
  .strict();

/** `PATCH /projects/:id/applications/:applicationId` */
export const answerProjectApplicationBodySchema = z
  .object({ status: z.enum(["accepted", "declined"]) })
  .strict();

/** `POST` and `PATCH /projects/:id/updates` (slice 19). Line breaks are kept, one blank line at most. */
export const projectUpdateBodySchema = z
  .object({
    body: z
      .string()
      .max(5000)
      .transform((text) => text.replace(/\r\n?/g, "\n").replace(/\n\s*\n/g, "\n\n").trim())
      .pipe(z.string().min(10).max(500)),
  })
  .strict();

/** `GET /projects/readme?repo=` */
/** AI help of the form (projects.md, slice 20). */
export const suggestProjectBodySchema = z.object({
  text: z.string().trim().min(100).max(PROJECT_BODY_MAX),
  locale: z.enum(["fr", "en"]),
});

export const projectReadmeQuerySchema = z.object({
  repo: githubRepoUrlSchema,
});

/** WebAuthn assertion JSON posted to sign a member operation (ADR 0011 §3). */
export const memberSigningAssertionSchema = z.object({
  id: z.string().min(1).max(1024),
  rawId: z.string().min(1).max(1024),
  type: z.literal("public-key"),
  response: z.object({
    authenticatorData: z.string().min(1).max(4096),
    clientDataJSON: z.string().min(1).max(8192),
    signature: z.string().min(1).max(1024),
    userHandle: z.string().max(1024).optional(),
  }),
  clientExtensionResults: z.record(z.string(), z.unknown()).default({}),
  authenticatorAttachment: z.string().max(64).optional(),
});

/** `POST /me/member-signing/prepare`: sign with this device's session key (#214). */
export const prepareMemberOperationBodySchema = z.object({
  sessionKeyId: z.string().uuid().optional(),
});

/** 65-byte secp256k1 signature of the digest, from the device's session key. */
export const memberSessionKeySignatureSchema = z.object({
  signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/),
});

export const submitMemberOperationBodySchema = z.union([
  memberSessionKeySignatureSchema,
  memberSigningAssertionSchema,
]);

/** `POST /me/session-keys`: the key stays in the browser, only its address is sent. */
export const createSessionKeyBodySchema = z.object({
  address: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  label: z.string().max(200).optional(),
});
