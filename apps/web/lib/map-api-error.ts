/**
 * Maps BFF/API HTTP status and machine-readable error codes to `errors.*` i18n keys.
 * API codes stay unchanged; translation happens at display time (ADR 0005).
 */

export type ApiErrorMessageKey =
  | "invalidCredentials"
  | "unauthorized"
  | "missingToken"
  | "forbidden"
  | "notFound"
  | "duplicate"
  | "conflict"
  | "invalidBody"
  | "invalidSubject"
  | "serviceUnavailable"
  | "serverError"
  | "emailTaken"
  | "loginNotConfigured"
  | "userNotFound"
  | "invalidRegex"
  | "contentModeration"
  | "cguRequired"
  | "challengeExpired"
  | "verificationFailed"
  | "notEligible"
  | "alreadyAttested"
  | "commentRejected"
  | "rateLimited"
  | "selfCertification"
  | "projectNotFound"
  | "voteNotFound"
  | "skillNotOnProject"
  | "invalidProject"
  | "projectNotOwned"
  | "selfInvite"
  | "alreadyInvited"
  | "alreadyContributor"
  | "teamFull"
  | "invitationDeclined"
  | "invitationNotPending"
  | "notContributor"
  | "contributorNotFound"
  | "invalidRepo"
  | "invalidDemoUrl"
  | "githubNotConfigured"
  | "repositoryNotLinked"
  | "ownProject"
  | "readmeNotFound"
  | "readmeTooLarge"
  | "githubRateLimited"
  | "githubUnavailable"
  | "selfVote"
  | "skillNotFound"
  | "alreadyApplied"
  | "alreadyValidated"
  | "applicationNotAccepted"
  | "applicationNotFound"
  | "applicationWithdrawn"
  | "mentorOnly"
  | "missionCancelled"
  | "missionCityRequired"
  | "missionInvitationDeclined"
  | "missionInvitationPending"
  | "missionNotPastParticipant"
  | "missionPersonAlreadyApplied"
  | "missionClosed"
  | "missionDeadlineAfterEnd"
  | "missionDeadlinePassed"
  | "missionEnded"
  | "missionFull"
  | "missionHasCertifications"
  | "missionHasParticipants"
  | "missionHidden"
  | "missionNotFound"
  | "missionNotOpen"
  | "ownMission"
  | "placesBelowAccepted"
  | "blocked"
  | "alreadyReported"
  | "messageDeleted"
  | "requestPending"
  | "contactNotAllowed"
  | "noteRequired"
  | "alreadyConnected"
  | "alreadyRequested"
  | "requestTooSoon"
  | "connectionNotFound"
  | "requestTextOnly"
  | "requestTooLong"
  | "requestNotPending"
  | "imageTooSmall"
  | "coverChanged"
  | "invalidImage"
  | "unknown";

export type ApiErrorBody = {
  error?: string;
  existingId?: string;
};

export type ApiErrorInput = {
  status: number;
  body?: string | ApiErrorBody | null;
};

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly existingId?: string;

  constructor(status: number, code: string, existingId?: string) {
    super(code);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
    this.existingId = existingId;
  }
}

const CODE_TO_KEY: Record<string, ApiErrorMessageKey> = {
  invalid_credentials: "invalidCredentials",
  unauthorized: "unauthorized",
  missing_token: "missingToken",
  forbidden: "forbidden",
  not_found: "notFound",
  response_not_found: "notFound",
  duplicate: "duplicate",
  invalid_body: "invalidBody",
  invalid_subject: "invalidSubject",
  database_unavailable: "serviceUnavailable",
  insert_failed: "serverError",
  update_failed: "serverError",
  create_failed: "serverError",
  email_taken: "emailTaken",
  login_not_configured: "loginNotConfigured",
  user_not_found: "userNotFound",
  invalid_regex: "invalidRegex",
  content_moderation: "contentModeration",
  cannot_change_admin_role: "forbidden",
  cgu_required: "cguRequired",
  challenge_expired: "challengeExpired",
  verification_failed: "verificationFailed",
  not_eligible: "notEligible",
  already_attested: "alreadyAttested",
  comment_rejected: "commentRejected",
  rate_limited: "rateLimited",
  self_certification: "selfCertification",
  self_vote: "selfVote",
  skill_not_found: "skillNotFound",
  mentor_only: "mentorOnly",
  content_rejected: "contentModeration",
  mission_not_found: "missionNotFound",
  project_not_found: "projectNotFound",
  vote_not_found: "voteNotFound",
  skill_not_on_project: "skillNotOnProject",
  invalid_project: "invalidProject",
  project_not_owned: "projectNotOwned",
  self_invite: "selfInvite",
  already_invited: "alreadyInvited",
  already_contributor: "alreadyContributor",
  team_full: "teamFull",
  invitation_declined: "invitationDeclined",
  invitation_not_pending: "invitationNotPending",
  not_contributor: "notContributor",
  contributor_not_found: "contributorNotFound",
  invalid_repo: "invalidRepo",
  invalid_demo_url: "invalidDemoUrl",
  github_not_configured: "githubNotConfigured",
  repository_not_linked: "repositoryNotLinked",
  own_project: "ownProject",
  readme_not_found: "readmeNotFound",
  readme_too_large: "readmeTooLarge",
  github_rate_limited: "githubRateLimited",
  github_unavailable: "githubUnavailable",
  application_not_found: "applicationNotFound",
  validation_not_found: "notFound",
  mission_full: "missionFull",
  mission_ended: "missionEnded",
  mission_deadline_passed: "missionDeadlinePassed",
  city_required: "missionCityRequired",
  mission_invitation_declined: "missionInvitationDeclined",
  invitation_pending: "missionInvitationPending",
  not_a_past_participant: "missionNotPastParticipant",
  person_already_applied: "missionPersonAlreadyApplied",
  deadline_after_end: "missionDeadlineAfterEnd",
  mission_hidden: "missionHidden",
  mission_closed: "missionClosed",
  mission_not_open: "missionNotOpen",
  mission_cancelled: "missionCancelled",
  already_applied: "alreadyApplied",
  own_mission: "ownMission",
  already_validated: "alreadyValidated",
  application_not_accepted: "applicationNotAccepted",
  application_withdrawn: "applicationWithdrawn",
  places_below_accepted: "placesBelowAccepted",
  mission_has_certifications: "missionHasCertifications",
  mission_has_participants: "missionHasParticipants",
  blocked: "blocked",
  already_reported: "alreadyReported",
  message_deleted: "messageDeleted",
  request_pending: "requestPending",
  contact_not_allowed: "contactNotAllowed",
  note_required: "noteRequired",
  already_connected: "alreadyConnected",
  already_requested: "alreadyRequested",
  request_too_soon: "requestTooSoon",
  connection_not_found: "connectionNotFound",
  request_text_only: "requestTextOnly",
  request_too_long: "requestTooLong",
  request_not_pending: "requestNotPending",
  image_too_small: "imageTooSmall",
  cover_changed: "coverChanged",
  invalid_image: "invalidImage",
  invalid_file_type: "invalidImage",
  not_author: "forbidden",
  cannot_report_own_message: "invalidBody",
};

const STATUS_FALLBACK: Partial<Record<number, ApiErrorMessageKey>> = {
  401: "unauthorized",
  403: "forbidden",
  404: "notFound",
  409: "conflict",
  429: "rateLimited",
  500: "serverError",
  503: "serviceUnavailable",
};

export function parseApiErrorBody(
  body: string | ApiErrorBody | null | undefined,
): ApiErrorBody | null {
  if (body == null || body === "") return null;
  if (typeof body === "object") return body;
  try {
    const parsed = JSON.parse(body) as unknown;
    if (parsed && typeof parsed === "object" && "error" in parsed) {
      return parsed as ApiErrorBody;
    }
  } catch {
    return null;
  }
  return null;
}

export function extractApiErrorCode(input: ApiErrorInput): {
  code: string;
  existingId?: string;
} {
  const parsed = parseApiErrorBody(input.body);
  if (parsed?.error) {
    return { code: parsed.error, existingId: parsed.existingId };
  }
  return { code: `http_${input.status}` };
}

export function mapApiError(input: ApiErrorInput): ApiErrorMessageKey {
  const { code } = extractApiErrorCode(input);
  if (CODE_TO_KEY[code]) return CODE_TO_KEY[code]!;
  const statusKey = STATUS_FALLBACK[input.status];
  if (statusKey) return statusKey;
  return "unknown";
}

/** Throws {@link ApiRequestError} from a non-OK fetch response body. */
export function throwFromApiResponse(status: number, bodyText: string): never {
  const parsed = parseApiErrorBody(bodyText);
  const code = parsed?.error ?? `http_${status}`;
  throw new ApiRequestError(status, code, parsed?.existingId);
}
