export type User = {
  id: string;
  name: string;
};

export type HelpRequestStatus = "open" | "resolved";

export type SubjectSummary = {
  id: string;
  name: string;
  slug: string;
  icon: string;
  accentColor: string;
};

export type Subject = SubjectSummary & {
  postsCount: number;
  description?: string;
};

export type HelpRequest = {
  id: string;
  title: string;
  /** Author's user id. An old row without a known account gives a short name (`bob`) instead. Never an email. */
  authorId: string;
  /** Public profile UUID (`users.id`) when the author is a registered user. */
  authorProfileId?: string;
  /** Display name of the registered author (full name, or derived from the email). */
  authorDisplayName?: string;
  createdAt: string;
  /** Tags mentor / domaine (MOC). Absent ou vide si non utilisé. */
  tags?: string[];
  /** Corps de la demande (Rails post body). */
  body?: string;
  codeSnippet?: string;
  codeLanguage?: string;
  urgent?: boolean;
  status?: HelpRequestStatus;
  mentorHelpRequested?: boolean;
  subjectId?: string;
  subject?: SubjectSummary;
  educationLevel?: string;
  aiSummary?: string;
  likesCount?: number;
  responsesCount?: number;
  bookmarksCount?: number;
  updatedAt?: string;
  /** Masqué du fil public tant que modération en attente. */
  flaggedForModeration?: boolean;
  /** Soft delete — visible pour l'auteur uniquement. */
  deletedAt?: string;
  /** The author's project this request is for. Absent once the project is deleted. */
  project?: HelpRequestProject;
};

/** Project a help request was opened for (projects.md, slice 8). */
export type HelpRequestProject = { id: string; title: string };

export type FeedPagination = {
  page: number;
  limit: number;
  total: number;
};

export type FeedWidgets = {
  unanswered?: HelpRequest[];
};

/** What `GET /feed` lists. `requests` when absent; `subject` and `tag` give requests only. */
export type FeedType = "all" | "requests" | "projects";

/**
 * `GET /feed?state=`: the requests a helper, or someone looking for a solution,
 * wants to see (help-requests.md). `unanswered` and `urgent` are open.
 */
export type FeedState = "open" | "unanswered" | "urgent" | "resolved";

/** A request close to a title being typed. `helpful`: the reply that helped its author. */
export type SimilarHelpRequest = {
  id: string;
  title: string;
  status: HelpRequestStatus;
  responsesCount: number;
  createdAt: string;
  helpful?: { excerpt: string; hasCode: boolean; authorName?: string };
};

/** `GET /help-requests/similar?title=`: three at most, solved ones first. */
export type SimilarHelpRequestsResponse = {
  items: SimilarHelpRequest[];
};

/** A request the member can help with, and why: their skills and subjects it matches. */
export type HelpSuggestion = {
  request: HelpRequest;
  topics: string[];
};

/** `GET /me/help-suggestions`: open requests that match what the app knows about the member. */
export type HelpSuggestionsResponse = {
  items: HelpSuggestion[];
  pagination: { page: number; limit: number; total: number };
  /** Every skill and subject looked at. Empty: nothing is known about the member yet. */
  topics: string[];
};

/** The line of a project in the feed (projects.md, slice 18): its latest news. */
export type FeedProject = {
  project: Pick<
    Project,
    "id" | "title" | "skills" | "voteCount" | "lookingForHelp" | "openSpots"
  >;
  news: {
    /**
     * `created`: the text is the summary. `spot`: the title of the newest open
     * spot. `update`: the latest update, by its author (slice 19).
     */
    kind: "created" | "spot" | "update";
    text: string;
    date: string;
    person: MissionPerson;
  };
};

/** JSON body of `GET /feed` from `apps/api`. */
export type FeedResponse = {
  items: HelpRequest[];
  /** With `type=all` or `projects`: those of this page. To sort with `items` by date. */
  projects?: FeedProject[];
  pagination?: FeedPagination;
  widgets?: FeedWidgets;
};

export type SubjectsResponse = {
  items: Subject[];
};

export type SubjectDetailResponse = {
  item: Subject;
};

export type Response = {
  id: string;
  helpRequestId: string;
  body: string;
  /** Author's user id. An old row without a known account gives a short name (`bob`) instead. Never an email. */
  authorId: string;
  /** Public profile UUID (`users.id`) when the author is a registered user. */
  authorProfileId?: string;
  /** Display name of the registered author (full name, or derived from the email). */
  authorDisplayName?: string;
  createdAt?: string;
  codeSnippet?: string;
  codeLanguage?: string;
  flaggedForModeration?: boolean;
  /** The author of the request says that this reply helped. One per request. */
  helpful?: true;
};

/** `PUT /help-requests/:id/helpful-response`. `DELETE` takes the mark off. */
export type SetHelpfulResponseBody = {
  responseId: string;
};

/** Corps JSON pour `POST /help-requests` (auteur = sujet JWT, voir ADR 0001). */
export type CreateHelpRequestBody = {
  title: string;
  tags?: string[];
  body?: string;
  codeSnippet?: string;
  codeLanguage?: string;
  subjectId?: string;
  urgent?: boolean;
  educationLevel?: string;
  /** One of the author's own projects. Cannot be changed afterwards. */
  projectId?: string;
};

/** Corps JSON pour `PATCH /help-requests/:id`. */
export type UpdateHelpRequestBody = {
  title?: string;
  body?: string;
  codeSnippet?: string | null;
  codeLanguage?: string;
  tags?: string[];
  subjectId?: string | null;
  urgent?: boolean;
  status?: HelpRequestStatus;
  educationLevel?: string;
};

/** Réponse `201` création demande (+ indices stub MOC). */
export type CreateHelpRequestResponse = {
  item: HelpRequest;
  hints?: {
    /** Éligible handoff Rubberduck (externe) — source : agent `POST /routing/evaluate` (#68). */
    rubberduckEligible?: boolean;
  };
};

/** Réponse `200`/`201` mise à jour demande. */
export type UpdateHelpRequestResponse = {
  item: HelpRequest;
};

/** Métadonnées quand `GET /help-requests/:id?filterByCertifications=true` (mentor JWT). */
export type CertificationFilterMeta = {
  applied: true;
  totalCount: number;
  visibleCount: number;
};

/** JSON body of `GET /help-requests/:id` from `apps/api`. */
export type HelpRequestDetailResponse = {
  item: HelpRequest;
  responses?: Response[];
  certificationFilter?: CertificationFilterMeta;
};

/** Corps JSON pour `POST /help-requests/:id/responses` (auteur = sujet JWT). */
export type CreateResponseBody = {
  body: string;
  codeSnippet?: string;
  codeLanguage?: string;
};

/** Réponse `201` création réponse. */
export type CreateResponseResponse = {
  item: Response;
};

/** Corps JSON pour `PATCH /help-requests/:id/responses/:responseId`. */
export type UpdateResponseBody = {
  body?: string;
  codeSnippet?: string | null;
  codeLanguage?: string;
};

/** Réponse `200` mise à jour réponse. */
export type UpdateResponseResponse = {
  item: Response;
};

/** Réponse toggle like (Rails posts#likes). */
export type ToggleLikeResponse = {
  liked: boolean;
  likesCount: number;
  item?: HelpRequest;
};

/** Réponse toggle bookmark. */
export type ToggleBookmarkResponse = {
  bookmarked: boolean;
  bookmarksCount: number;
  item?: HelpRequest;
};

/** Listes scopées utilisateur (`GET /me/help-requests`, `GET /me/bookmarks`). */
export type MyHelpRequestsResponse = {
  items: HelpRequest[];
};

/** Sidebar counters (`GET /me/badges`): counts, no list to download. */
export type MeBadgesResponse = {
  /** Unread messages across the viewer's inbox. Message requests are not counted. */
  unreadMessages: number;
  /** Message requests the viewer has neither accepted nor ignored (connections.md). */
  messageRequests: number;
  /** Connection requests the viewer has neither accepted nor ignored (connections.md, slice 3). */
  connectionRequests: number;
  /** Requests of the viewer accepted since they last opened their crew. */
  connectionAnswers: number;
  /** The viewer's help requests that received at least one response. */
  answeredHelpRequests: number;
  /** Projects the viewer is invited to contribute to (projects.md, slice 9). */
  projectInvitations: number;
  /** Applications waiting for the viewer's answer, on their projects (slice 16). */
  projectApplications: number;
  /** Answers to the viewer's own applications they have not seen yet (slice 16). */
  projectAnswers: number;
  /** Applications to the viewer's missions they can still accept (missions.md, slice 5). */
  missionApplications: number;
  /** Deliverables on the viewer's missions waiting to be validated. */
  missionDeliverables: number;
  /** Answers and validations the viewer has not seen, on their applications to missions. */
  missionAnswers: number;
  /** New missions that match an alert of the viewer, since they last opened the list (slice 8). */
  missionAlerts: number;
  /** Missions the viewer is invited to, and can still join (slice 11). */
  missionInvitations: number;
};

/** Rôles MVP (claim JWT — ADR 0001 extension). */
export type UserRole = "student" | "mentor" | "admin";

/**
 * Who can contact a member first (connections.md, slice 2). People the member
 * has dealt with always can. `shared_context`: a project, a mission or a help
 * request in common.
 */
export type ContactPolicy = "everyone" | "shared_context" | "nobody";

/**
 * Who sees a member's crew (connections.md, slice 4). `connections`: the members
 * of that crew. They only see the people who chose to show theirs too.
 */
export type ConnectionsVisibility = "only_me" | "connections";

/** Profil utilisateur (privé — `GET /auth/me`, `PATCH /users/me`). */
export type UserProfile = {
  id: string;
  email: string;
  role: UserRole;
  displayName: string;
  fullName?: string;
  headline?: string;
  bio?: string;
  avatarUrl?: string;
  educationLevel?: string;
  cguAcceptedAt?: string;
  notifyOnComment?: boolean;
  notifyOnMessage?: boolean;
  /** Push notifications about missions (missions.md, slice 6). */
  notifyOnMission?: boolean;
  contactPolicy?: ContactPolicy;
  connectionsVisibility?: ConnectionsVisibility;
  /** Other members find them by name or skill (member-search.md). Null: not asked yet, not found. */
  searchable?: boolean | null;
  certificationTags?: string[];
  competenceSubjects?: SubjectSummary[];
  createdAt: string;
  updatedAt: string;
};

/** Profil public (`GET /users/:id`). */
export type UserPublicProfile = {
  id: string;
  role: UserRole;
  displayName: string;
  headline?: string;
  bio?: string;
  avatarUrl?: string;
  educationLevel?: string;
  /** GitHub user name, when the member shows it. */
  githubLogin?: string;
  competenceSubjects?: SubjectSummary[];
  stats: {
    postsCount: number;
    responsesCount: number;
  };
  createdAt?: string;
};

export type UserStats = UserPublicProfile["stats"];

/** Corps JSON pour `POST /auth/login` (email préféré ; `userId` legacy dev). */
export type LoginBody = {
  email?: string;
  password: string;
  /** Alias legacy `bob` / `alice` → `*@dev.local` en dev uniquement. */
  userId?: string;
};

/** Réponse `200` de `POST /auth/login`. */
export type LoginResponse = {
  ok: true;
  userId: string;
  role: UserRole;
};

/** Corps JSON pour `POST /auth/register`. */
export type RegisterBody = {
  email: string;
  password: string;
  passwordConfirmation?: string;
  fullName: string;
  educationLevel?: string;
  headline?: string;
  acceptCgu: true;
  /** `true` when the form said that members can find them by name or skill. Left out: asked later. */
  searchable?: boolean;
};

/** Réponse `201` / `200` de `POST /auth/register`. */
export type RegisterResponse = {
  ok: true;
  userId: string;
  role: UserRole;
};

/** Corps JSON pour `POST /auth/passkey/register/options`. */
export type PasskeyRegisterOptionsBody = {
  fullName: string;
  email?: string;
  acceptCgu?: true;
  /** As in `RegisterBody`. */
  searchable?: boolean;
};

/** Réponse `POST /auth/passkey/register/options`. */
export type PasskeyRegisterOptionsResponse = {
  options: unknown;
};

/** Réponse `POST /auth/passkey/register/verify`. */
export type PasskeyRegisterVerifyResponse = {
  ok: true;
  verified: true;
  userId: string;
  role: UserRole;
};

/** Réponse `POST /auth/passkey/login/options`. */
export type PasskeyLoginOptionsResponse = {
  options: unknown;
};

/** Réponse `POST /auth/passkey/login/verify`. */
export type PasskeyLoginVerifyResponse = {
  ok: true;
  verified: true;
  userId: string;
  role: UserRole;
};

/** Entrée passkey dans `GET /auth/passkey/credentials`. */
export type PasskeyCredentialSummary = {
  id: string;
  credentialId: string;
  deviceType?: string;
  backedUp: boolean;
  transports?: string[];
  createdAt: string;
  lastUsedAt?: string;
  /** P-256 (ES256) passkey: can own the member's Intuition account (ADR 0011 §6). */
  signsOnIntuition: boolean;
  /** Owner passkey of the member's current account. */
  ownsAccount: boolean;
};

/** Réponse `GET /auth/passkey/credentials`. */
export type PasskeyCredentialListResponse = {
  items: PasskeyCredentialSummary[];
};

/** One member smart account (ADR 0011). No balance: it is never shown as money. */
export type MemberAccountSummary = {
  /** EIP-55 address on Intuition. */
  address: string;
  /** Set once the member's first operation has deployed it. */
  deployedAt?: string;
  /** `(person) linkedAccount (account)` triple, once published. */
  linkTripleId?: string;
  linkTxHash?: string;
  linkedAt?: string;
  createdAt: string;
};

/**
 * Réponse `GET /me/member-account`. `needs_passkey`: the member has no P-256
 * passkey yet and must add one before their first attestation.
 */
export type MemberAccountResponse =
  | { status: "needs_passkey"; previousAccounts: MemberAccountSummary[] }
  | {
      status: "ready";
      account: MemberAccountSummary;
      /** Accounts of deleted or lost passkeys: their links stay on-chain. */
      previousAccounts: MemberAccountSummary[];
    };

/**
 * `GET /me/member-signing`: what the member still has to sign on Intuition
 * (ADR 0011 §3). `pending` rows count in the app but carry no proof yet.
 */
export type MemberSigningSummary = {
  /** False while the bundler and paymaster are not configured. */
  enabled: boolean;
  pending: number;
  submitted: number;
  confirmed: number;
  failed: number;
};

/** Options for `navigator.credentials.get`: the operation hash is the challenge. */
export type MemberSigningWebAuthnOptions = {
  rpId: string;
  allowCredentials: { id: string; transports?: string[] }[];
  userVerification: "required";
};

/** Common fields of a prepared operation. */
export type PreparedMemberOperation = {
  id: string;
  userOpHash: string;
  /** Prepare again after this. */
  validUntil: string;
  /** Rows this operation signs (at most 10 per operation). */
  count: number;
};

/**
 * `POST /me/member-signing/prepare` (body `{ sessionKeyId? }`).
 * - `signer: "passkey"`: called before the click (Safari user gesture); the
 *   click calls `navigator.credentials.get` with `operation.challenge`.
 * - `signer: "session_key"` (#214): the device's key signs `operation.digest`
 *   with no prompt.
 * - `session_key_unusable`: the key is expired, used up, revoked or its
 *   approval is stale; approve a new one (one passkey prompt).
 */
export type PrepareMemberOperationResponse =
  | { status: "needs_passkey"; pending: number }
  | { status: "nothing_to_sign"; pending: number }
  | { status: "session_key_unusable"; pending: number }
  | {
      status: "ready";
      signer: "passkey";
      pending: number;
      operation: PreparedMemberOperation & {
        /** base64url of the hash, for `navigator.credentials.get`. */
        challenge: string;
      };
      webauthn: MemberSigningWebAuthnOptions;
    }
  | {
      status: "ready";
      signer: "session_key";
      pending: number;
      sessionKeyId: string;
      operation: PreparedMemberOperation & {
        /** 32 bytes the session key signs (EIP-191 of the hash). */
        digest: string;
      };
    };

/** Body of `POST /me/member-signing/operations/:id/submit`: the WebAuthn assertion JSON. */
export type MemberSigningAssertion = {
  id: string;
  rawId: string;
  type: "public-key";
  response: {
    authenticatorData: string;
    clientDataJSON: string;
    signature: string;
    userHandle?: string;
  };
  clientExtensionResults: Record<string, unknown>;
  authenticatorAttachment?: string;
};

/** Body of the submit route for a session-key operation: 65-byte secp256k1 signature of `digest`. */
export type MemberSessionKeySignature = { signature: string };

export type MemberSessionKeyStatus =
  | "pending_approval"
  | "approved"
  | "active"
  | "revoking"
  | "revoked";

/** One device allowed to sign without a prompt (ADR 0011 §3a). */
export type MemberSessionKeySummary = {
  id: string;
  /** Address of the device's key. */
  address: string;
  label?: string;
  status: MemberSessionKeyStatus;
  validUntil: string;
  quota: number;
  used: number;
  /** Can sign now: approved or active, not expired, quota left. */
  usable: boolean;
  createdAt: string;
  lastUsedAt?: string;
};

/** `GET /me/session-keys`. */
export type MemberSessionKeyListResponse = { items: MemberSessionKeySummary[] };

/** Body of `POST /me/session-keys`: the key is generated in the browser. */
export type CreateMemberSessionKeyBody = { address: string; label?: string };

/** `POST /me/session-keys`: approve with one passkey prompt signing `approval.challenge`. */
export type CreateMemberSessionKeyResponse = {
  sessionKey: MemberSessionKeySummary;
  approval: { challenge: string; webauthn: MemberSigningWebAuthnOptions };
};

/** `POST /me/session-keys/:id/approve` (body: WebAuthn assertion). */
export type ApproveMemberSessionKeyResponse = { sessionKey: MemberSessionKeySummary };

/**
 * `POST /me/session-keys/:id/revoke`: a key never installed on-chain is
 * revoked at once; an installed one needs a passkey-signed operation
 * (submit it like any other).
 */
export type RevokeMemberSessionKeyResponse =
  | { status: "revoked" }
  | Extract<PrepareMemberOperationResponse, { status: "ready"; signer: "passkey" }>;

export type SubmitMemberOperationResponse = {
  status: "submitted";
  userOpHash: string;
  count: number;
};

/** Réponse `POST /auth/logout`. */
export type LogoutResponse = {
  ok: true;
};

/**
 * `?auth_error=` after a Google sign-in: `oauth_failed` on the landing page,
 * `google_account_exists` on `/login`, when the address is on an account whose
 * member never proved that it is theirs.
 */
export type OAuthAuthError = "oauth_failed" | "google_account_exists";

/** `GET /auth/google/config`: public, read before offering "Continue with Google". */
export type GoogleConfigResponse = {
  configured: boolean;
};

/** `GET /me/google`: the Google account that signs in to this account. */
export type GoogleAccountResponse = {
  configured: boolean;
  account: { email: string | null; linkedAt: string } | null;
};

/** `?google=` on the profile, after connecting Google. */
export type GoogleLinkResult = "linked" | "denied" | "already_linked" | "failed";

/** Erreur API lorsque Google OAuth n'est pas configuré. */
export type OAuthNotConfiguredError = "oauth_not_configured";

/** Réponse `GET /auth/me`. */
export type AuthMeResponse = {
  /** Account id (`users.id`), as in `/users/:id` and `authorProfileId`. */
  userId: string;
  role: UserRole;
  displayName?: string;
  fullName?: string;
  headline?: string;
  bio?: string;
  avatarUrl?: string;
  educationLevel?: string;
  cguAcceptedAt?: string;
  notifyOnComment?: boolean;
  notifyOnMessage?: boolean;
  /** Push notifications about missions (missions.md, slice 6). */
  notifyOnMission?: boolean;
  contactPolicy?: ContactPolicy;
  connectionsVisibility?: ConnectionsVisibility;
  /** Other members find them by name or skill (member-search.md). Null: not asked yet, not found. */
  searchable?: boolean | null;
  certificationTags?: string[];
  competenceSubjects?: SubjectSummary[];
};

/** Corps JSON pour `PATCH /users/me`. */
export type UpdateUserMeBody = {
  fullName?: string;
  headline?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
  educationLevel?: string | null;
  notifyOnComment?: boolean;
  notifyOnMessage?: boolean;
  /** Push notifications about missions (missions.md, slice 6). */
  notifyOnMission?: boolean;
  contactPolicy?: ContactPolicy;
  connectionsVisibility?: ConnectionsVisibility;
  searchable?: boolean;
  subjectIds?: string[];
  certificationTags?: string[];
};

/** Réponse `PATCH /users/me`. */
export type UpdateUserMeResponse = {
  item: UserProfile;
};

/** Réponse `POST /users/me/avatar`. */
export type UploadAvatarResponse = {
  avatarUrl: string;
};

/** Réponse `DELETE /users/me/avatar`. */
export type DeleteAvatarResponse = {
  ok: true;
};

/** Optional body of `POST /legal/accept`: `searchable` as in `RegisterBody`. */
export type AcceptLegalBody = { searchable?: boolean };

/** Réponse `POST /legal/accept`. */
export type AcceptLegalResponse = {
  ok: true;
  cguAcceptedAt: string;
};

export type PublicUserTab = "posts" | "responses";

/** Réponse `GET /users/:id` (onglet posts ou responses). */
export type PublicUserResponse = {
  profile: UserPublicProfile;
  tab: PublicUserTab;
  items: HelpRequest[] | Response[];
  pagination: FeedPagination;
};

/** Item enrichi de `GET /mentor/feed` — demande taguée + signalisation réponses. */
export type MentorFeedItem = HelpRequest & {
  responseCount: number;
  lastResponseAt: string | null;
  hasUnreadForMentor: boolean;
};

/** JSON body of `GET /mentor/feed` — demandes avec tags mentor/domaine. */
export type MentorFeedResponse = {
  items: MentorFeedItem[];
};

export type ResourceStatus = "pending" | "published" | "rejected";

export type Resource = {
  id: string;
  title: string;
  body: string;
  /** Author's user id (`users.id`), as in `/users/:id`. */
  authorId: string;
  /** Author's display name (full name, or derived from the email). */
  authorDisplayName?: string;
  status: ResourceStatus;
  subjectId?: string;
  subject?: SubjectSummary;
  tags?: string[];
  createdAt: string;
  updatedAt: string;
};

export type ResourcesListResponse = {
  items: Resource[];
  pagination: FeedPagination;
};

export type ResourceDetailResponse = {
  item: Resource;
};

/** Why a member gives a -1 (resource-votes.md, decision 4). */
export type ResourceVoteReason =
  | "outdated"
  | "incorrect"
  | "off_topic"
  | "low_quality";

export type ResourceVoteValue = 1 | -1;

/** Why the viewer cannot vote. Absent when they can. */
export type ResourceVoteBlocker =
  | "anonymous"
  | "self_vote"
  | "not_eligible";

/** The viewer's own active vote. */
export type ResourceViewerVote = {
  value: ResourceVoteValue;
  reason?: ResourceVoteReason;
  comment?: string;
  updatedAt: string;
  /**
   * The vote on-chain, from the voter's own account (ADR 0011 §2b). Absent
   * when member signing is off or nothing is queued for it.
   */
  signature?: {
    /** `pending`: not signed yet; `submitted`: on its way; `confirmed`: on-chain. */
    status: "pending" | "submitted" | "confirmed";
    /** Set once signed. */
    account?: string;
    /** Transaction of the deposit, once on-chain. */
    txHash?: string;
  };
};

/** The resource's terms on Intuition (ADR 0011 §2b), once the operator created them. */
export type ResourceProof = {
  network: "intuition-testnet";
  /** `(resource) hasTag (useful)`: +1s deposit in its vault. */
  claimTripleId: string;
  /** Its counter vault: -1s deposit there. */
  againstTripleId: string;
  /** `(resource) authoredBy (author)`. */
  authorshipTripleId: string;
  /** Transaction that created the authorship; absent if it already existed. */
  txHash?: string;
  publishedAt: string;
};

/** `GET /resources/:id/votes`: counts are voters with an active vote. */
export type ResourceVotesResponse = {
  up: number;
  down: number;
  /** Set once the resource's terms are on Intuition. */
  proof?: ResourceProof;
  /** -1 counts per reason. */
  downReasons: Record<ResourceVoteReason, number>;
  viewer: {
    canVote: boolean;
    blocker?: ResourceVoteBlocker;
    vote?: ResourceViewerVote;
  };
};

/** `PUT /resources/:id/vote`: casts or switches the viewer's vote. */
export type CastResourceVoteBody = {
  value: ResourceVoteValue;
  /** Required on -1, rejected on +1. */
  reason?: ResourceVoteReason;
  comment?: string;
};

/** `GET /users/:id/resource-score`: votes on the user's published resources. */
export type UserResourceScoreResponse = {
  up: number;
  down: number;
  /** Published resources by this user. */
  resources: number;
};

export type CreateResourceBody = {
  title: string;
  body: string;
  subjectId: string;
  tags?: string[];
};

export type UpdateResourceBody = {
  title?: string;
  body?: string;
  subjectId?: string | null;
  tags?: string[];
};

export type CreateResourceResponse = {
  item: Resource;
};

export type UpdateResourceResponse = {
  item: Resource;
};

export type SubjectRequestStatus = "pending" | "approved" | "rejected";

export type SubjectRequest = {
  id: string;
  name: string;
  description?: string;
  status: SubjectRequestStatus;
  createdAt: string;
  updatedAt: string;
};

export type CreateSubjectRequestBody = {
  name: string;
  description?: string;
};

export type CreateSubjectRequestResponse = {
  item: SubjectRequest;
};

export type MentorDashboardStats = {
  myResourcesCount: number;
  pendingResourcesCount: number;
  helpMentorQueueCount: number;
};

export type MentorDashboardResponse = {
  stats: MentorDashboardStats;
  myResources: Resource[];
  pendingResources: Resource[];
  helpMentorQueue: HelpRequest[];
};

export type ApproveResourceResponse = {
  item: Resource;
};

export type ConversationParticipantSummary = {
  id: string;
  displayName: string;
  avatarUrl?: string;
};

/** `image` and `file` (PDF) since #241 lot 3. */
export type MessageKind = "text" | "audio" | "video" | "image" | "file";

/** `upload`: an image or PDF picked from the device (#241 lot 3). */
export type AttachmentSource = "microphone" | "camera" | "screen" | "upload";

export type ChatMessageAttachment = {
  url: string;
  mimeType: string;
  sizeBytes: number;
  durationMs?: number;
  source?: AttachmentSource;
  /** #241 lot 3: original file name of an image or PDF. */
  name?: string;
};

/** Message temps réel / REST — aligné Rails `Message#as_chat_json`. */
export type ChatMessage = {
  id: string;
  kind: MessageKind;
  body?: string;
  attachment?: ChatMessageAttachment;
  userId: string;
  userName: string;
  avatarUrl?: string;
  createdAt: string;
  type: "message";
  /** Video messages only (#197): annotations not deleted. */
  annotationCount?: number;
  /** Video messages only: annotations and replies by the other participant, unread by the viewer. */
  unreadAnnotationCount?: number;
  /**
   * #241: set when the author deleted the message. A deleted message keeps its
   * place, author, kind and time, with no `body` and no `attachment`.
   */
  deletedAt?: string;
  /** #241 lot 2: last edit of a text message by its author. */
  editedAt?: string;
  /** #241 lot 2: excerpt of the message this one replies to. */
  replyTo?: ChatMessageReplyExcerpt;
  /** #241 lot 2: reactions, from the viewer's point of view (`mine`). */
  reactions?: ChatMessageReaction[];
};

/** The six reactions offered on a message (#241). `❤️` includes U+FE0F. */
export type ChatReactionEmoji = "👍" | "❤️" | "😂" | "😮" | "🙏" | "✅";

export type ChatMessageReaction = {
  emoji: ChatReactionEmoji;
  count: number;
  /** The viewer reacted with this emoji. */
  mine: boolean;
};

export type ChatMessageReplyExcerpt = {
  id: string;
  userId: string;
  userName: string;
  kind: MessageKind;
  /** First 140 characters of the text or caption. */
  excerpt?: string;
  /** The quoted message was deleted. */
  deleted: boolean;
};

/** `PATCH /conversations/:id/messages/:messageId` (#241 lot 2). */
export type UpdateMessageBody = {
  body: string;
};

export type UpdateMessageResponse = {
  item: ChatMessage;
};

/** `PUT|DELETE /conversations/:id/messages/:messageId/reactions/:emoji`. */
export type MessageReactionsResponse = {
  reactions: ChatMessageReaction[];
};

/** Socket: a text message was edited. `item` carries no `reactions`. */
export type MessageUpdatedSocketEvent = {
  type: "message.updated";
  conversationId: string;
  item: ChatMessage;
};

/** Socket: reaction counts changed. Clients keep their own `mine`. */
export type MessageReactionsSocketEvent = {
  type: "message.reactions";
  conversationId: string;
  messageId: string;
  /** Who reacted or removed a reaction, and what. */
  userId: string;
  emoji: ChatReactionEmoji;
  added: boolean;
  counts: Array<{ emoji: ChatReactionEmoji; count: number }>;
};

/** Socket: a participant read the conversation up to `lastReadAt`. */
export type ConversationReadSocketEvent = {
  type: "conversation.read";
  conversationId: string;
  userId: string;
  lastReadAt: string;
};

/** Socket: the other participant is typing (relayed, never stored). */
export type ConversationTypingSocketEvent = {
  type: "conversation.typing";
  conversationId: string;
  userId: string;
};

/** `DELETE /conversations/:id/messages/:messageId` (#241). */
export type DeleteMessageResponse = {
  item: ChatMessage;
};

/** WebSocket event sent to both participants when a message is deleted (#241). */
export type MessageDeletedSocketEvent = {
  type: "message.deleted";
  conversationId: string;
  messageId: string;
  deletedAt: string;
};

/**
 * What the viewer did with a conversation someone else started (connections.md,
 * slice 1). `pending`: a message request. `ignored`: set aside, still readable.
 */
export type ConversationRequestState = "accepted" | "pending" | "ignored";

/**
 * Why the viewer cannot send. `request_pending`: one message, until the other
 * person answers. `contact_not_allowed`: the other person's setting refuses a
 * first message from them (on the thread only, not in the list).
 */
export type ConversationSendBlocker = "blocked" | "request_pending" | "contact_not_allowed";

/** The most telling thing two members share in the app. */
export type SharedContext =
  | { kind: "project" | "mission"; id: string; title: string }
  /** A help request one of them answered for the other. */
  | { kind: "help"; id: string; title: string; answeredBy: "me" | "them" };

/** Request fields of a conversation, on the inbox and on the thread. */
export type ConversationRequestFields = {
  /** Missing on an older API: read as `accepted`. */
  requestState?: ConversationRequestState;
  /** What the two share, on a pending or ignored request. */
  context?: SharedContext;
  /** Set when `canSend` is false. */
  sendBlocker?: ConversationSendBlocker;
  /** The viewer's next message waits as a request: text only, 500 characters at most. */
  nextMessageIsRequest?: boolean;
};

export type ConversationInboxItem = ConversationRequestFields & {
  id: string;
  topic?: string;
  updatedAt: string;
  otherParticipant: ConversationParticipantSummary;
  lastMessage?: ChatMessage;
  unreadCount: number;
  /** #241: the viewer blocked the other participant. */
  blockedByMe?: boolean;
  /** #241: false while a block holds in either direction, or a request waits. */
  canSend?: boolean;
};

/** `PATCH /conversations/:id/request`, by the person who received it. */
export type UpdateConversationRequestBody = { status: "accepted" | "ignored" };

export type UpdateConversationRequestResponse = { requestState: ConversationRequestState };

export type ConversationSummary = {
  id: string;
  topic?: string;
  updatedAt: string;
  otherParticipant: ConversationParticipantSummary;
};

export type ConversationsListResponse = {
  items: ConversationInboxItem[];
};

export type CreateConversationBody = {
  recipientId: string;
  helpRequestId?: string;
};

export type CreateConversationResponse = {
  item: ConversationSummary;
};

export type MessagesListResponse = ConversationRequestFields & {
  items: ChatMessage[];
  pagination: FeedPagination;
  /** #241: the viewer blocked the other participant. */
  blockedByMe?: boolean;
  /** #241: false while a block holds in either direction, or a request waits. */
  canSend?: boolean;
  /** #241 lot 2: when the other participant last read the conversation ("Seen"). */
  peerLastReadAt?: string;
  /** #241 lot 3: older messages exist before the first item (`before=` loads them). */
  hasOlder?: boolean;
  /** #241 lot 3: newer messages exist after the last item (an `around` window). */
  hasNewer?: boolean;
};

/** #241 lot 3 — `GET /conversations/search?q=&page=`. */
export type ConversationSearchHitSource = "message" | "annotation" | "annotation_reply";

export type ConversationSearchHit = {
  conversationId: string;
  otherParticipant: ConversationParticipantSummary;
  /** The message to open; for annotation hits, the annotated video message. */
  messageId: string;
  source: ConversationSearchHitSource;
  annotationId?: string;
  authorId: string;
  authorName: string;
  messageKind: MessageKind;
  createdAt: string;
  /** Plain text around the first match, at most ~200 characters. */
  excerpt: string;
  /** `[start, end)` offsets of matched words in `excerpt`. */
  highlights: Array<[number, number]>;
};

export type ConversationSearchResponse = {
  items: ConversationSearchHit[];
  pagination: { page: number; limit: number; hasMore: boolean };
};

/** #241 lot 3 — web push. `GET /push/config`. */
export type PushConfigResponse = {
  enabled: boolean;
  /** VAPID public key (base64url), when enabled. */
  publicKey?: string;
};

/** `POST /me/push-subscriptions`: `PushSubscription.toJSON()` from the browser. */
export type PushSubscriptionBody = {
  endpoint: string;
  /** Always sent by browsers (usually null); ignored by the API. */
  expirationTime?: number | null;
  keys: { p256dh: string; auth: string };
};

/** What a push carries. Never the message text: lock screens show notifications. */
export type PushNotificationPayload = {
  type: "chat";
  conversationId: string;
  senderName: string;
  activity: "message" | "annotation" | "reply";
  messageKind: MessageKind;
  /** Path to open, without locale. */
  url: string;
};

/**
 * What a push about a mission says (missions.md, slices 6 to 11). Accepted and
 * not selected are one event: a refusal does not show on a locked screen.
 * `public/sw.js` has a text for each one, and must be deployed before the API
 * sends a new one.
 */
export type MissionPushEvent =
  | "application"
  | "answer"
  | "deliverable"
  | "validated"
  /** Slice 7: the mission is cancelled, or completed; a participant left. */
  | "cancelled"
  | "closed"
  | "left"
  /** Slice 8: a new mission matches an alert. */
  | "published"
  /** Slice 11: an invitation, and the answer that makes someone a participant. */
  | "invited"
  | "joined";

/** A push about a mission. */
export type MissionPushPayload = {
  type: "mission";
  missionId: string;
  missionTitle: string;
  event: MissionPushEvent;
  /** Who applied, delivered, left, invites or joined. */
  actorName?: string;
  /** `published` only: labels of the skills that match an alert. */
  skills?: string[];
  /** Path to open, without locale. */
  url: string;
};

/**
 * What a push about a help request says (help-requests.md). `public/sw.js` has a
 * text for each one, and must be deployed before the API sends a new one.
 */
export type HelpRequestPushEvent =
  /** To the author of the request: someone replied. */
  | "reply"
  /** To who replied: the author says that it helped. */
  | "helpful";

/** A push about a help request. Never the text of the reply. */
export type HelpRequestPushPayload = {
  type: "help_request";
  helpRequestId: string;
  requestTitle: string;
  event: HelpRequestPushEvent;
  /** Who replied, or whom the reply helped. */
  actorName?: string;
  /** Path to open, without locale. */
  url: string;
};

/** #241 — reports and blocks in the chat. */
export type ChatReportReason = "spam" | "harassment" | "inappropriate" | "other";
export type ChatReportStatus = "open" | "resolved" | "dismissed";

/** `POST /conversations/:id/reports`. No `messageId`: the other person is reported. */
export type CreateChatReportBody = {
  messageId?: string;
  reason: ChatReportReason;
  details?: string;
  /** Also block the reported person. */
  block?: boolean;
};

export type CreateChatReportResponse = {
  item: { id: string; status: ChatReportStatus; createdAt: string };
  blocked: boolean;
};

/** `POST /users/:id/block`, `DELETE /users/:id/block`. */
export type UserBlockResponse = {
  blocked: boolean;
};

/** Someone the viewer blocked. */
export type BlockedMember = {
  id: string;
  displayName: string;
  avatarUrl?: string;
  blockedAt: string;
};

/** `GET /me/blocks`, newest first. */
export type MyBlocksResponse = {
  items: BlockedMember[];
};

/** `GET /users/:id/contact`: what the viewer can do from this member's profile. */
export type UserContactResponse = {
  /** The viewer blocked this member. */
  blockedByMe: boolean;
  /** Why the viewer cannot write to this member. Missing: they can. */
  contactBlocker?: Exclude<ConversationSendBlocker, "request_pending">;
  /** Where to report this member: a conversation they wrote in. */
  reportConversationId?: string;
};

/** A member as `/crew` shows them. */
export type ConnectionMember = {
  id: string;
  displayName: string;
  avatarUrl?: string;
  headline?: string;
};

/** Someone in the viewer's crew. */
export type MemberConnection = {
  member: ConnectionMember;
  since: string;
  /** They accepted the viewer's request, who has not opened `/crew` since. */
  unseen?: true;
};

export type IncomingConnectionRequest = {
  member: ConnectionMember;
  requestedAt: string;
  note?: string;
  context?: SharedContext;
};

/** `waiting` also covers a request that was ignored: its author is never told. */
export type OutgoingConnectionRequest = {
  member: ConnectionMember;
  requestedAt: string;
  state: "waiting" | "expired";
};

export type MyConnectionsState = "accepted" | "incoming" | "outgoing";

/** `GET /me/connections?state=&page=`, 24 per page. */
export type MyConnectionsResponse<S extends MyConnectionsState = MyConnectionsState> = {
  items: {
    accepted: MemberConnection;
    incoming: IncomingConnectionRequest;
    outgoing: OutgoingConnectionRequest;
  }[S][];
  pagination: { page: number; limit: number; hasMore: boolean };
};

/**
 * `GET /users/:id/connections?page=`: the crew of a member, for someone in it.
 * Says nothing about the people left out, nor how many there are.
 */
export type UserConnectionsResponse = {
  items: ConnectionMember[];
  pagination: { page: number; limit: number; hasMore: boolean };
};

/** A member found by name or by skill. */
export type MemberSearchResult = {
  member: ConnectionMember;
  /**
   * `outgoing`: the viewer asked, and waits; an ignored request reads the same.
   * A request the viewer ignored themselves reads `none`.
   */
  connection: "none" | "outgoing" | "incoming" | "connected";
  /** What the two share. */
  context?: SharedContext;
};

/**
 * `GET /users?q=&skill=&page=`: the viewer's crew first, then the people they
 * share something with, then the others. Without a skill there is one page, and
 * `hasMore` asks for a more precise name.
 */
export type MemberSearchResponse = {
  items: MemberSearchResult[];
  pagination: { page: number; limit: number; hasMore: boolean };
};

/** Why the viewer cannot ask. */
export type ConnectionRequestBlocker = "blocked" | "contact_not_allowed" | "request_too_soon";

/** `GET /users/:id/connection`, and the answer of the routes that change it. */
export type UserConnectionResponse = {
  /** A request of the viewer reads `outgoing` even when it was ignored. */
  state: "none" | "outgoing" | "incoming" | "connected";
  canRequest: boolean;
  requestBlocker?: ConnectionRequestBlocker;
  /** Nothing in common: the viewer must say who they are. */
  noteRequired: boolean;
  context?: SharedContext;
  /** `outgoing` and `incoming`: when it was sent. `connected`: since when. */
  at?: string;
  /** `incoming`: what the other person wrote. */
  note?: string;
  /** `incoming`: the viewer ignored it, and can still accept. */
  ignored?: true;
};

/** `POST /users/:id/connection`. */
export type CreateConnectionBody = { note?: string };

/** `PATCH /users/:id/connection`, by the person who received the request. */
export type UpdateConnectionBody = { status: "accepted" | "ignored" };

/** `POST /users/:id/connection/reports`, by the person who received the request. */
export type CreateConnectionReportBody = {
  reason: ChatReportReason;
  details?: string;
  /** Also block the reported person. */
  block?: boolean;
};

export type ChatReportSource = "message" | "connection_request";

export type AdminChatReportUser = {
  id: string;
  displayName: string;
  email: string;
};

export type AdminChatReport = {
  id: string;
  reason: ChatReportReason;
  details?: string;
  status: ChatReportStatus;
  createdAt: string;
  handledAt?: string;
  handledBy?: AdminChatReportUser;
  reporter: AdminChatReportUser;
  reportedUser: AdminChatReportUser;
  source: ChatReportSource;
  /** Missing for a connection request. */
  conversationId?: string;
  /** The reported connection request, as it was. */
  connectionRequest?: {
    note?: string;
    sentAt: string;
    /** The note is no longer in the request: answered, taken back, or erased by an admin. */
    erasedSince: boolean;
  };
  /** The reported message as it was when reported. Absent when a person is reported. */
  message?: {
    id?: string;
    kind: MessageKind;
    body?: string;
    createdAt: string;
    /** Media of the message, kept while the report is open. */
    attachment?: { url: string; mimeType: string };
    /** The author deleted it after the report. */
    deletedSince: boolean;
  };
};

export type AdminChatReportsResponse = {
  items: AdminChatReport[];
};

/** `PATCH /admin/chat-reports/:id`. */
export type UpdateAdminChatReportBody = {
  status: ChatReportStatus;
  /** Delete the reported message for both participants (resolving only). */
  deleteMessage?: boolean;
};

export type UpdateAdminChatReportResponse = {
  item: AdminChatReport;
};

export type CreateMessageBody = {
  body: string;
  /** #241 lot 2: reply to a message of the same conversation. */
  replyToMessageId?: string;
};

export type CreateMessageResponse = {
  item: ChatMessage;
};

export type MarkConversationReadResponse = {
  ok: true;
  lastReadAt: string;
};

/** #197 — rectangle on the video frame, relative coordinates in [0, 1]. */
export type MessageAnnotationRect = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export type MessageAnnotationReply = {
  id: string;
  annotationId: string;
  author: ConversationParticipantSummary;
  /** Absent once deleted. */
  body?: string;
  editedAt?: string;
  deletedAt?: string;
  createdAt: string;
};

export type MessageAnnotation = {
  id: string;
  messageId: string;
  author: ConversationParticipantSummary;
  atMs: number;
  rect?: MessageAnnotationRect;
  /** Absent once deleted. */
  body?: string;
  resolvedAt?: string;
  resolvedBy?: string;
  editedAt?: string;
  deletedAt?: string;
  createdAt: string;
  updatedAt: string;
  replies: MessageAnnotationReply[];
};

export type MessageAnnotationsResponse = {
  items: MessageAnnotation[];
  unreadCount: number;
};

export type CreateMessageAnnotationBody = {
  atMs: number;
  rect?: MessageAnnotationRect;
  body: string;
};

export type UpdateMessageAnnotationBody = {
  body?: string;
  resolved?: boolean;
};

export type MessageAnnotationResponse = {
  item: MessageAnnotation;
};

export type CreateMessageAnnotationReplyBody = {
  body: string;
};

export type MessageAnnotationReplyResponse = {
  item: MessageAnnotationReply;
};

export type MarkMessageAnnotationsReadResponse = {
  ok: true;
  lastReadAt: string;
};

/** Events on the conversation WebSocket, next to bare `ChatMessage` objects (`type: "message"`). */
export type MessageAnnotationSocketEvent = {
  type: "annotation.created" | "annotation.updated" | "annotation.deleted";
  messageId: string;
  annotation: MessageAnnotation;
};

export type MessageAnnotationReplySocketEvent = {
  type:
    | "annotation_reply.created"
    | "annotation_reply.updated"
    | "annotation_reply.deleted";
  messageId: string;
  annotationId: string;
  reply: MessageAnnotationReply;
};

/** The recipient accepted the request: the sender can write again. */
export type ConversationRequestAcceptedSocketEvent = {
  type: "conversation.request_accepted";
  conversationId: string;
};

export type ChatSocketEvent =
  | ChatMessage
  | MessageDeletedSocketEvent
  | MessageUpdatedSocketEvent
  | MessageReactionsSocketEvent
  | ConversationReadSocketEvent
  | ConversationTypingSocketEvent
  | ConversationRequestAcceptedSocketEvent
  | MessageAnnotationSocketEvent
  | MessageAnnotationReplySocketEvent;

/**
 * Sent on `GET /me/ws`: something the inbox or the sidebar counts show changed
 * (new, edited or deleted message, read marker, connection request). Refetch
 * `GET /conversations` and `GET /me/badges`.
 */
export type InboxChangedSocketEvent = {
  type: "inbox.changed";
  /** Missing for a connection without a conversation. */
  conversationId?: string;
};

/** Short-lived JWT for WebSocket handoff (BFF → browser → API WS). */
export type ConversationWsTokenResponse = {
  token: string;
  expiresIn: number;
};

export type DenylistPattern = {
  id: string;
  label: string;
  pattern: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export type AdminDashboardStats = {
  totalUsers: number;
  totalHelpRequests: number;
  flaggedCount: number;
  pendingSubjectRequests: number;
  pendingResources: number;
  openProjectReports: number;
};

export type AdminDashboardResponse = {
  stats: AdminDashboardStats;
  recentHelpRequests: HelpRequest[];
};

export type AdminModerationFlaggedResponse = {
  item: Response;
  helpRequest?: HelpRequest;
};

export type AdminModerationResponse = {
  flaggedHelpRequests: HelpRequest[];
  flaggedResponses: AdminModerationFlaggedResponse[];
};

export type AdminDenylistPatternsResponse = {
  items: DenylistPattern[];
};

export type CreateDenylistPatternBody = {
  label: string;
  pattern: string;
  active?: boolean;
};

export type CreateDenylistPatternResponse = {
  item: DenylistPattern;
};

export type UpdateDenylistPatternResponse = {
  item: DenylistPattern;
};

export type AdminUserSummary = {
  id: string;
  email: string;
  role: UserRole;
  displayName: string;
  createdAt: string;
};

export type AdminUsersResponse = {
  items: AdminUserSummary[];
};

export type PromoteAdminBody = {
  admin: boolean;
};

export type AdminSubjectRequestItem = SubjectRequest & {
  authorId: string;
  authorEmail?: string;
  authorDisplayName?: string;
};

export type AdminSubjectRequestsResponse = {
  pending: AdminSubjectRequestItem[];
  approved: AdminSubjectRequestItem[];
  rejected: AdminSubjectRequestItem[];
};

export type UpdateAdminSubjectRequestBody = {
  status: SubjectRequestStatus;
};

export type UpdateAdminSubjectRequestResponse = {
  item: AdminSubjectRequestItem;
};

export type SuggestTagsBody = {
  title?: string;
  body?: string;
};

export type SuggestTagsResponse = {
  tags: string[];
};

/** Corps `POST /tags/suggest` (`apps/agent`, interne). */
export type AgentTagsSuggestBody = {
  title?: string;
  body?: string;
};

export type AgentTagsSuggestResponse = {
  tags: string[];
};

export type AgentSummaryGenerateBody = {
  title: string;
  body?: string;
  codeSnippet?: string;
  /** `helpful`: the reply that the author chose, quoted as the solution. */
  responses?: Array<{ authorName: string; body: string; helpful?: boolean }>;
};

export type AgentSummaryGenerateResponse = {
  summary: string;
};

/** Corps `POST /routing/evaluate` (`apps/agent`, interne). */
export type AgentRoutingEvaluateBody = {
  title: string;
  tags?: string[];
  authorId?: string;
};

/** Réponse `POST /routing/evaluate` — #68 mappe `suggestRubberduckRedirect` → `hints.rubberduckEligible`. */
export type AgentRoutingEvaluateResponse = {
  suggestRubberduckRedirect: boolean;
  reason?: string;
};

/** Corps `POST /moderation/evaluate` (`apps/agent`, interne). */
export type AgentModerationEvaluateBody = {
  content: string;
};

/** Réponse `POST /moderation/evaluate` — second avis Claude après hit regex/denylist. */
export type AgentModerationEvaluateResponse = {
  flagged: boolean;
};

/** `GET /health` of `apps/agent` (internal). `ai`: it has a key for Claude. */
export type AgentHealthResponse = {
  status: "ok";
  ai: boolean;
};

/** Body of `POST /projects/suggest` (`apps/agent`, internal; projects.md, slice 20). */
export type AgentProjectSuggestBody = {
  /** Description of the project, often a README. */
  text: string;
  /** Language of the summary. */
  locale: "fr" | "en";
  /** Active skills of the catalogue: the only ones Claude can answer with. */
  skills: Array<{ slug: string; label: string }>;
};

export type AgentProjectSuggestResponse = {
  /** Null when the text says too little. */
  summary: string | null;
  /** Slugs. */
  skills: string[];
};

/** Payload outbox `help_request.created` (bridge Intuition #67). */
export type HelpRequestCreatedOutboxPayload = {
  id: string;
  title: string;
  authorId: string;
  tags?: string[];
};

/** Payload outbox `certification.attested` (ADR 0009). No consumer until the publisher ships. */
export type CertificationAttestedOutboxPayload = {
  id: string;
  recipientId: string;
  attesterId: string;
  skillId: string;
};

/** Payload outbox `experience.attested` (ADR 0010 §4). */
export type ExperienceAttestedOutboxPayload = {
  id: string;
  missionId: string;
  recipientId: string;
  attesterId: string;
};

export type HelpRequestSummaryRequestedOutboxPayload = {
  id: string;
};

/** Événements outbox Postgres — évolution Phase 4 (ADR 0004). */
export type OutboxEvent =
  | {
      type: "help_request.created";
      payload: HelpRequestCreatedOutboxPayload;
    }
  | {
      type: "help_request.rubberduck_handoff";
      payload: { id: string; title: string };
    }
  | {
      type: "help_request.summary_requested";
      payload: HelpRequestSummaryRequestedOutboxPayload;
    }
  | {
      type: "certification.attested";
      payload: CertificationAttestedOutboxPayload;
    }
  | {
      type: "experience.attested";
      payload: ExperienceAttestedOutboxPayload;
    };

/** Skill in the +1 catalogue (`GET /skills`, ADR 0009). */
export type Skill = {
  id: string;
  slug: string;
  label: string;
  active: boolean;
};

export type SkillsResponse = {
  items: Skill[];
};

/** Person who gave a +1, as shown on the recipient's profile. */
export type CertificationAttester = {
  id: string;
  displayName: string;
  avatarUrl?: string;
};

/** Public proof of a +1 once the publisher wrote it on Intuition (ADR 0009 §6). */
export type CertificationProof = {
  network: "intuition-testnet";
  /** `(claim) attestedBy (peer)` triple id. */
  attestationTripleId: string;
  /** `(person) expertIn (skill)` triple id, shared by every +1 on that skill. */
  claimTripleId: string;
  /** Transaction that created the +1; absent if it already existed on-chain. */
  txHash?: string;
  publishedAt: string;
  /**
   * Set when the attester's own account deposited on the +1 (member signing,
   * ADR 0011 §2). Absent: All-Aboard recorded it on their behalf (ADR 0009).
   */
  signedByAttester?: {
    /** The attester's smart account. */
    account: string;
    /** Transaction of their deposit. */
    txHash?: string;
  };
};

/** One peer +1 on a profile (`GET /users/:id/certifications`). */
export type Certification = {
  id: string;
  skillId: string;
  attester: CertificationAttester;
  comment?: string;
  createdAt: string;
  /** Set once published on-chain; absent while pending. */
  proof?: CertificationProof;
};

export type SkillCertificationGroup = {
  skill: Skill;
  count: number;
  items: Certification[];
};

export type UserCertificationsResponse = {
  items: SkillCertificationGroup[];
};

/** `GET /users/:id/certifications/eligibility` for the signed-in viewer. */
export type CertificationEligibilityResponse = {
  eligible: boolean;
  /** Skills the viewer has already +1'd on this profile (not withdrawn). */
  attestedSkillIds: string[];
};

export type CreateCertificationBody = {
  skillId: string;
  comment?: string;
};

export type CreateCertificationResponse = {
  item: Certification;
};

export type AdminSkillsResponse = {
  items: Skill[];
};

export type CreateSkillBody = {
  slug: string;
  label: string;
};

export type AdminSkillResponse = {
  item: Skill;
};

/** State of the certification publisher in this API process (ADR 0009 §5). */
export type CertificationPublisherStatus =
  | { state: "off"; reason: string }
  | {
      state: "on";
      operator: string;
      /** Operator balance in tTRUST, null until the first read succeeds. */
      balance: string | null;
      lowBalance: boolean | null;
      balanceCheckedAt: string | null;
    };

/** A +1 the publisher gave up on after the maximum number of attempts. */
export type AdminFailedCertification = {
  id: string;
  recipientId: string;
  attesterId: string;
  skillLabel: string;
  publishAttempts: number;
  publishError: string | null;
  createdAt: string;
};

/** `GET /admin/certifications/publisher`. */
export type AdminCertificationPublisherResponse = {
  publisher: CertificationPublisherStatus;
  counts: {
    published: number;
    /** Not withdrawn, not published, still retried automatically. */
    waiting: number;
    /** Not withdrawn, not published, out of attempts: needs a replay. */
    failed: number;
  };
  /** Oldest first, at most 50. */
  failed: AdminFailedCertification[];
};

/** `POST /admin/certifications/:id/republish`. */
export type RepublishCertificationResponse = {
  id: string;
  queued: true;
};

// --- Missions and experience certifications (#193, ADR 0010) ---

export type MissionKind = "personal_project" | "freelance" | "hackathon";

export type MissionStatus = "open" | "in_progress" | "completed" | "cancelled";

export type MissionApplicationStatus =
  | "pending"
  | "accepted"
  | "rejected"
  | "withdrawn";

/** Why a mission takes no application (missions.md, slice 2). */
export type MissionClosedReason =
  /** The author started it. */
  | "started"
  /** Completed, cancelled or hidden. */
  | "closed"
  /** Every place is taken. Opens again when one is free. */
  | "full"
  /** Its last day has passed. */
  | "ended"
  /** The last day to apply has passed (slice 9). */
  | "deadline";

/** Where the work of a mission happens (missions.md, slice 9). */
export type MissionWorkMode = "remote" | "on_site" | "hybrid";

/** A person as shown on missions: author, applicant, validator. */
export type MissionPerson = {
  id: string;
  displayName: string;
  avatarUrl?: string;
  /** For the author, on `GET /missions/:id` only. */
  headline?: string;
};

/**
 * What an author of missions has done (missions.md, slice 10). Public facts,
 * never a score. Zero, or absent: nothing to show.
 */
export type MissionAuthorRecord = {
  /** Completed, with at least one person validated. */
  completedMissions: number;
  /** Distinct people. They are never named here. */
  validatedPeople: number;
  /** Median days to the first answer. Absent when it is not shown, without saying why. */
  answerDays?: number;
};

/** Why the answer time shows or not. For the author alone. */
export type MissionAnswerTimes = {
  /** Applications of the last 12 months, answered or left without an answer. */
  received: number;
  answered: number;
  /** Median days to the first answer, shown or not. */
  days?: number;
  shown: boolean;
  /** Answers missing to reach 4 out of 5. */
  toAnswer?: number;
};

/** The viewer's own application, embedded in a mission they applied to. */
export type MissionViewerApplication = {
  id: string;
  status: MissionApplicationStatus;
};

export type Mission = {
  id: string;
  kind: MissionKind;
  title: string;
  description: string;
  githubRepoUrl?: string;
  /** Free text, information only. */
  compensation?: string;
  places: number;
  acceptedCount: number;
  /** Applications not withdrawn. For the author only (missions.md, slice 3). */
  applicationCount?: number;
  startsAt?: string;
  endsAt?: string;
  status: MissionStatus;
  /** Absent on missions posted before slice 9. */
  workMode?: MissionWorkMode;
  /** With `on_site` and `hybrid`. */
  city?: string;
  /** Time needed, free text. */
  workload?: string;
  /** Last day to apply, included. */
  applyBy?: string;
  /** Computed on read from the status, the places, the end date and the deadline. */
  applicationsOpen: boolean;
  applicationsClosedReason?: MissionClosedReason;
  /** Hidden by moderation. Only its author and admins can read it. */
  hidden?: true;
  skills: Skill[];
  author: MissionPerson;
  createdAt: string;
  updatedAt: string;
  viewerApplication?: MissionViewerApplication;
  /** On `GET /missions/:id`, for a member who can apply: what the author will see. */
  viewerProofs?: MissionProofs;
  /** On `GET /missions`: matches an alert, published since the viewer last opened the list. */
  isNew?: true;
  /** On `GET /missions/:id`. */
  authorRecord?: MissionAuthorRecord;
  /** On `GET /missions/:id`: the author invites the viewer, who did not answer yet. */
  viewerInvitation?: {
    /** False while every place is taken. */
    canJoin: boolean;
  };
};

/** `GET /me/mission-alerts`: skills the viewer has an alert for (missions.md, slice 8). */
export type MissionAlertsResponse = {
  items: Skill[];
};

/** `GET /missions/alert-reach`. `members` is left out below 5. */
export type MissionAlertReachResponse = {
  members?: number;
};

export type MissionsResponse = {
  items: Mission[];
};

export type MissionResponse = {
  item: Mission;
};

export type CreateMissionBody = {
  kind: MissionKind;
  title: string;
  description: string;
  githubRepoUrl?: string | null;
  compensation?: string | null;
  places?: number;
  startsAt?: string | null;
  endsAt?: string | null;
  /** The form asks for it. Optional here for older clients. */
  workMode?: MissionWorkMode;
  /** Required with `on_site` and `hybrid`, erased with `remote`. */
  city?: string | null;
  workload?: string | null;
  /** Not later than `endsAt`. */
  applyBy?: string | null;
  skillIds?: string[];
};

/** Author edit. `status` only moves to `completed` or `cancelled`, or back to `open`. */
export type UpdateMissionBody = Partial<CreateMissionBody> & {
  status?: MissionStatus;
};

/** Public proof of a validation once published (ADR 0010 §2). */
export type ExperienceProof = {
  network: "intuition-testnet";
  /** `(claim) attestedBy (mentor)` triple id. */
  attestationTripleId: string;
  /** `(person) contributedTo (mission)` triple id. */
  claimTripleId: string;
  txHash?: string;
  publishedAt: string;
};

/** The validation of one application, as the author and the applicant see it. */
export type MissionValidation = {
  id: string;
  comment?: string;
  createdAt: string;
  proof?: ExperienceProof;
};

/**
 * What All-Aboard knows of a member for the skills a mission wants (missions.md,
 * slice 4). Everything is public on their profile. Facts, never a score: the
 * sources are not added together.
 */
export type MissionProofs = {
  /** One per skill of the mission, in the order the mission lists them. */
  skills: {
    skill: Skill;
    /** Active peer +1s. */
    peers: number;
    /** Distinct members vouching for it through their projects. */
    projectVoters: number;
    /** Validated missions that wanted this skill. */
    missions: number;
  }[];
  /** Skills with at least one peer +1, and distinct people who gave them. */
  skillsWithPeers: number;
  peers: number;
  /** Validated missions, whatever their skills: the total and the 3 latest. */
  missions: {
    total: number;
    latest: (
      | { id: string; title: string; author: MissionPerson; validatedAt: string; hidden?: undefined }
      /** Hidden by moderation: it counts, without its title or a link. */
      | { hidden: true; author: MissionPerson; validatedAt: string }
    )[];
  };
  /** Projects with a wanted skill, or all of them when the mission has none. */
  projects: { total: number; best: { id: string; title: string; repoProof?: RepoProof }[] };
};

/** Visible to the mission's author and to the applicant only. */
export type MissionApplication = {
  id: string;
  missionId: string;
  applicant: MissionPerson;
  message: string;
  status: MissionApplicationStatus;
  deliverableUrl?: string;
  decidedAt?: string;
  createdAt: string;
  validation?: MissionValidation;
  /** On the author's board, while the mission is open or in progress. */
  proofs?: MissionProofs;
  /**
   * On the applicant's own list: an answer, a validation, or the end of the
   * mission, that they have not read.
   */
  unseen?: true;
  /** An accepted participant withdrew. The author's board keeps the line. */
  leftAt?: string;
  /** They accepted an invitation (slice 11). `message` is empty. */
  joinedByInvitation?: true;
};

export type CreateMissionApplicationBody = {
  message: string;
};

export type MissionApplicationResponse = {
  item: MissionApplication;
};

/** Author decision on a pending (or previously decided) application. */
export type MissionApplicationDecisionBody = {
  decision: "accepted" | "rejected";
};

/** Applicant update once accepted. `null` clears the link. */
export type UpdateMissionApplicationBody = {
  deliverableUrl: string | null;
};

export type ValidateMissionApplicationBody = {
  comment?: string;
};

/** `GET /me/missions`: the dashboard board of a mission author. */
export type MyMissionsResponse = {
  items: { mission: Mission; applications: MissionApplication[] }[];
  answers: MissionAnswerTimes;
};

/** Why nobody can join a mission by invitation any more (missions.md, slice 11). */
export type MissionInvitationBlocker =
  | "mission_hidden"
  | "mission_closed"
  | "mission_ended"
  | "mission_full";

/** For the author and admins. A cancelled one is not listed. */
export type MissionInvitation = {
  person: MissionPerson;
  status: "pending" | "accepted" | "declined";
  invitedAt: string;
  answeredAt?: string;
};

/** Someone who took part in another mission of the author: the latest one. */
export type MissionInvitationCandidate = {
  person: MissionPerson;
  mission: { id: string; title: string };
  validated: boolean;
};

/** `GET /missions/:id/invitations`. */
export type MissionInvitationsResponse = {
  items: MissionInvitation[];
  /** For the author, while someone can join. Latest participation first. */
  candidates: MissionInvitationCandidate[];
  blocker?: MissionInvitationBlocker;
};

export type CreateMissionInvitationBody = { userId: string };
export type AnswerMissionInvitationBody = { status: "accepted" | "declined" };

/** `GET /me/mission-invitations`: the ones the viewer can still accept. */
export type MyMissionInvitationsResponse = {
  items: { mission: Mission; invitedAt: string }[];
};

/** `POST /missions/:id/applications/decline-pending`. */
export type DeclinePendingResponse = {
  declined: number;
};

/** `GET /users/:id/missions`: the missions a member posted, for their profile. */
export type UserMissionsResponse = {
  record: MissionAuthorRecord;
  /** The 5 latest, without the cancelled and hidden ones. */
  items: Mission[];
};

/** `GET /me/mission-applications`: the applicant's side of the dashboard. */
export type MyMissionApplicationsResponse = {
  items: { mission: Mission; application: MissionApplication }[];
};

/** One experience certification on a profile (`GET /users/:id/experiences`). */
export type ExperienceCertification = {
  id: string;
  mission:
    | { id: string; kind: MissionKind; title: string; hidden?: undefined }
    /** Hidden by moderation: the work stays, without the title or a link. */
    | { kind: MissionKind; hidden: true };
  attester: MissionPerson;
  comment?: string;
  deliverableUrl?: string;
  createdAt: string;
  proof?: ExperienceProof;
};

export type UserExperiencesResponse = {
  items: ExperienceCertification[];
};

// --- Projects (Docs/product/projects.md) ---

export type ProjectRepository = {
  /** `owner/repo` today. */
  fullName: string;
  /** The repository it was copied from. */
  forkOf?: string;
  language?: string;
  /** SPDX id, for example `MIT`. */
  license?: string;
  /** Last push, on any branch. */
  lastActivityAt?: string;
  archived?: boolean;
};

/**
 * `owner`: the repository is on the member's own GitHub account, and is not a
 * fork. `contributor`: it has commits of theirs.
 */
export type RepoProof = {
  kind: "owner" | "contributor";
  /** `contributor` only. */
  commitCount?: number;
  verifiedAt: string;
};

export type RepoCheckReason =
  /** Private, deleted or misspelt. */
  | "repository_missing"
  /** On another account, without commits of the member. */
  | "no_commits"
  /** A fork without commits of the member. */
  | "fork_without_commits"
  /** The GitHub account no longer exists. */
  | "account_missing";

/**
 * `failing`: the badge still shows, and the next check decides. `none`: GitHub
 * found no link.
 */
export type ProjectRepoCheck = {
  status: "not_connected" | "pending" | "verified" | "failing" | "none";
  reason?: RepoCheckReason;
};

/** `GET /me/github`. `configured: false`: the feature is off on this server. */
export type GithubAccountResponse = {
  configured: boolean;
  account: { login: string; showOnProfile: boolean; linkedAt: string } | null;
};

/** `PATCH /me/github`. */
export type UpdateGithubAccountBody = { showOnProfile: boolean };

/** `?github=` on the page the member comes back to. */
export type GithubLinkResult = "linked" | "denied" | "already_linked" | "failed";

export type ProjectCover = {
  /** New at each upload. */
  version: string;
  /** Written by the owner, for screen readers. */
  alt?: string;
};

/** A member's project: README-like page, optional GitHub repository. */
export type Project = {
  id: string;
  title: string;
  summary: string;
  /** Markdown. Absent when the project is only a link. */
  bodyMarkdown?: string;
  githubRepoUrl?: string;
  /** Where the project runs, `https` only (slice 12). */
  demoUrl?: string;
  /** What GitHub says of a public repository (slice 14). */
  repository?: ProjectRepository;
  /** Link of the project's owner with the repository, confirmed by GitHub. */
  repoProof?: RepoProof;
  /** For the owner and the co-contributors, on `GET /projects/:id`: where their own proof stands. */
  repoCheck?: ProjectRepoCheck;
  /** Files at `GET /projects/:id/cover/:version` (slice 13). */
  cover?: ProjectCover;
  /** For the owner, on `GET /projects/:id`: until they add another cover. */
  coverRemovedByModeration?: boolean;
  readmeImportedAt?: string;
  skills: Skill[];
  owner: MissionPerson;
  /** Co-contributors whose contribution is confirmed, in the order they joined (slice 9). */
  contributors: ProjectContributor[];
  /** On the team through a spot, not confirmed yet: no credit so far (slice 16). */
  newContributors: ProjectContributor[];
  /** Spots open now, on `GET /projects/:id` (slice 16). */
  spots?: ProjectSpot[];
  /** The same ones in short, in every project read (slice 17). None when the team is full. */
  openSpots: ProjectOpenSpot[];
  /** On `GET /projects/:id`: newest first, 20 at most (slice 19). */
  updates?: ProjectUpdate[];
  /** The signed-in viewer is invited to contribute, on `GET /projects/:id`. */
  viewerInvitation?: { invitedAt: string; expiresAt: string };
  /** Active +1s (withdrawn ones excluded). */
  voteCount: number;
  /** Set on `GET /projects/:id` for a signed-in viewer. */
  viewerHasVoted?: boolean;
  /** The viewer's +1 on-chain, from their own account (ADR 0011 §2c). */
  viewerVoteSignature?: ProjectVoteSignature;
  /** Members vouching for each skill of the project with their +1 (slice 7). */
  skillVouches: ProjectSkillVouch[];
  /** Skills the viewer vouches for, on `GET /projects/:id` with an active +1. */
  viewerVouchedSkillIds?: string[];
  /** Co-contributors (user ids) who joined after the viewer's active +1 (slice 10). */
  viewerVoteMissingIds?: string[];
  /** The viewer is a co-contributor: the skills they worked with, on `GET /projects/:id`. */
  viewerContributionSkillIds?: string[];
  /** Set once the project's terms are on Intuition. */
  proof?: ProjectProof;
  /** The owner has an open help request of less than 30 days for it (slice 8). */
  lookingForHelp: boolean;
  /** These requests, newest first, 5 at most. Set on `GET /projects/:id`. */
  helpRequests?: ProjectHelpRequest[];
  createdAt: string;
  updatedAt: string;
};

/**
 * `declined` and `left` are listed for the 30 days during which the member
 * cannot be invited again. Invitations are private: owner and admins only.
 */
export type ProjectTeamMemberStatus = "accepted" | "pending" | "expired" | "declined" | "left";

export type ProjectTeamMember = {
  person: MissionPerson;
  status: ProjectTeamMemberStatus;
  invitedAt: string;
  /** `accepted` only. False: joined through a spot, waits for "Has contributed" (slice 16). */
  confirmed?: boolean;
  /** What they wrote to join, while they are on the team. */
  application?: { spotTitle: string; message: string };
  repoProof?: RepoProof;
};

/** `GET /projects/:id/contributors`, owner or admin. */
export type ProjectTeamResponse = {
  items: ProjectTeamMember[];
  /** Co-contributors and live invitations count as taken. */
  seats: { taken: number; max: number };
};

export type InviteContributorBody = { userId: string };

/** `PATCH /projects/:id/contributors/me`: the member's own answer or departure. */
export type UpdateMyContributionBody = {
  status?: "accepted" | "declined" | "left";
  /**
   * Skills of the project the member worked with (slice 10): with `accepted`, or
   * alone once on the team. Replaces the list.
   */
  skillIds?: string[];
};

/** An invitation waiting for the viewer's answer. */
export type ProjectInvitation = {
  project: { id: string; title: string; summary: string; skills: Skill[] };
  owner: MissionPerson;
  invitedAt: string;
  expiresAt: string;
  /** Accepting withdraws this +1: a team member cannot +1 their project. */
  viewerHasVoted: boolean;
};

/** `GET /me/project-invitations` */
export type ProjectInvitationsResponse = { items: ProjectInvitation[] };

/** `PATCH /projects/:id/contributors/:userId`: the owner says they contributed. */
export type ConfirmContributorBody = { confirmed: true };

/** Someone a project looks for (projects.md, slice 16). */
export type ProjectSpot = {
  id: string;
  title: string;
  description: string;
  /** Skills wanted, on the project or not. */
  skills: Skill[];
  openedAt: string;
  /** The signed-in viewer's own application. Absent: they can apply. */
  viewerApplication?: "pending" | "declined";
};

/** What someone of the team wrote on how the project is going (projects.md, slice 19). */
export type ProjectUpdate = {
  id: string;
  /** Plain text, with line breaks. */
  body: string;
  author: MissionPerson;
  createdAt: string;
  editedAt?: string;
};

/** `POST /projects/:id/updates` and `PATCH /projects/:id/updates/:updateId`. */
export type ProjectUpdateBody = { body: string };

/** What a list says of an open spot. */
export type ProjectOpenSpot = Pick<ProjectSpot, "id" | "title" | "skills">;

export type CreateProjectSpotBody = { title: string; description: string; skillIds?: string[] };

/** Fields of the spot, or `status`: opening again restarts its 30 days. */
export type UpdateProjectSpotBody = Partial<CreateProjectSpotBody> | { status: "open" | "closed" };

/** An application waiting for the owner. */
export type ProjectSpotApplication = {
  id: string;
  applicant: MissionPerson;
  message: string;
  appliedAt: string;
};

/** A spot as its owner sees it. `expired`: open for more than 30 days. */
export type OwnedProjectSpot = Omit<ProjectSpot, "viewerApplication"> & {
  state: "open" | "expired" | "closed";
  applications: ProjectSpotApplication[];
};

/** `GET /projects/:id/applications`, owner only. Filled spots are left out. */
export type ProjectSpotsResponse = { items: OwnedProjectSpot[] };

export type ApplyToProjectSpotBody = { message: string };
export type AnswerProjectApplicationBody = { status: "accepted" | "declined" };

/** An application of the viewer. `filled`: someone else has the spot. */
export type MyProjectApplication = {
  id: string;
  project: { id: string; title: string };
  owner: MissionPerson;
  spot: { id: string; title: string };
  state: "pending" | "expired" | "accepted" | "declined" | "filled" | "closed";
  message?: string;
  appliedAt: string;
  answeredAt?: string;
  /** An answer the viewer has not seen yet. */
  unseen: boolean;
};

/** `GET /me/project-applications` */
export type MyProjectApplicationsResponse = { items: MyProjectApplication[] };

/** An active call for help, on the project page. */
export type ProjectHelpRequest = {
  id: string;
  title: string;
  createdAt: string;
  responsesCount: number;
  urgent: boolean;
};

/**
 * A member's +1 deposits, one per person it supports: confirmed once they all
 * are, with the transaction of the owner's. Absent when member signing is off
 * or nothing is queued.
 */
export type ProjectVoteSignature = {
  /** `pending`: not signed yet; `submitted`: on its way; `confirmed`: on-chain. */
  status: "pending" | "submitted" | "confirmed";
  /** Set once signed. */
  account?: string;
  /** Transaction of the deposit, once on-chain. */
  txHash?: string;
};

/** A co-contributor. */
export type ProjectContributor = MissionPerson & {
  /** Their own claim, once a +1 included them (slice 11). */
  proof?: ProjectProof;
  /** Their own link with the repository, confirmed by GitHub (slice 15). */
  repoProof?: RepoProof;
};

/**
 * A claim on Intuition (ADR 0011 §2c), created at the project's first +1 for
 * its owner, and at the first +1 that includes them for a co-contributor.
 */
export type ProjectProof = {
  network: "intuition-testnet";
  /** `(owner or co-contributor) contributedTo (project)`: +1s deposit in its vault. */
  claimTripleId: string;
  /** Transaction that created the claim; absent if it already existed. */
  txHash?: string;
  publishedAt: string;
};

/** One skill of a project and how many active +1s vouch for it. */
export type ProjectSkillVouch = {
  skillId: string;
  count: number;
};

/** `PUT /projects/:id/vote`: optional skills the voter vouches for. */
export type ProjectVoteBody = {
  /** Ids among the project's skills. Omitted: keep the current ones. */
  skillIds?: string[];
  /** Adds to an active +1 who joined the team since. A new +1 always includes the team. */
  includeTeam?: true;
};

/** `PUT /projects/:id/vote`: state after the +1. */
export type ProjectVoteResponse = {
  voteCount: number;
  viewerHasVoted: boolean;
  viewerVoteSignature?: ProjectVoteSignature;
  skillVouches: ProjectSkillVouch[];
  viewerVouchedSkillIds: string[];
  /** Co-contributors (user ids) the viewer's active +1 does not include. */
  viewerVoteMissingIds: string[];
};

/** `GET /users/:id/project-skill-vouches`: "Recognised through their projects". */
export type UserProjectSkillVouchesResponse = {
  items: { skill: Skill; voters: number }[];
};

export type ProjectResponse = {
  item: Project;
};

/** `GET /projects`: one page of the projects hub. */
export type ProjectsResponse = {
  items: Project[];
  page: number;
  hasMore: boolean;
};

/** `GET /users/:id/projects`: the profile "Projects" card. */
export type UserProjectsResponse = {
  items: Project[];
};

export type CreateProjectBody = {
  title: string;
  summary: string;
  bodyMarkdown?: string | null;
  githubRepoUrl?: string | null;
  /** `https` only, 300 characters. `null` clears it. */
  demoUrl?: string | null;
  /** Description of the cover, 140 characters. The image goes to `PUT /projects/:id/cover`. */
  coverAlt?: string | null;
  skillIds?: string[];
  /** The body was filled by the README import: the page says so. */
  readmeImported?: boolean;
};

export type UpdateProjectBody = Partial<CreateProjectBody>;

/** `not_theirs`: the reporter says it is not the owner's work. */
export type ProjectReportReason = "inappropriate" | "spam" | "not_theirs" | "other";

export type ProjectReportStatus = "open" | "resolved" | "dismissed";

/** `POST /projects/:id/reports`: any member who is not on the team. */
export type CreateProjectReportBody = {
  reason: ProjectReportReason;
  details?: string;
};

export type CreateProjectReportResponse = {
  item: { id: string; status: ProjectReportStatus; createdAt: string };
};

export type AdminProjectReportUser = {
  id: string;
  displayName: string;
  email: string;
};

export type AdminProjectReport = {
  id: string;
  reason: ProjectReportReason;
  details?: string;
  status: ProjectReportStatus;
  createdAt: string;
  handledAt?: string;
  /** Absent too when the owner deleted the project, which closes its reports. */
  handledBy?: AdminProjectReportUser;
  reporter: AdminProjectReportUser;
  project: {
    id: string;
    /** Its title today. */
    title: string;
    owner: AdminProjectReportUser;
    deleted: boolean;
    /** Helps to judge `not_theirs`. */
    repoProof?: RepoProof;
  };
  /** What the reporter saw. */
  reported: {
    title: string;
    summary: string;
    demoUrl?: string;
    /** `current`: the project still shows it. Absent once its files are deleted. */
    cover?: { version: string; current: boolean };
    /** Newest first, 5 at most, even those deleted since (slice 19). No author: account deleted. */
    updates: { body: string; createdAt: string; author?: AdminProjectReportUser }[];
  };
};

/** `GET /admin/project-reports`: open ones first, then newest first. */
export type AdminProjectReportsResponse = {
  items: AdminProjectReport[];
};

/** `PATCH /admin/project-reports/:id`. */
export type UpdateAdminProjectReportBody = {
  status: ProjectReportStatus;
  /** Delete the project and close its other open reports (resolving only). */
  deleteProject?: boolean;
  /** Remove the reported cover, if the project still shows it (resolving only). */
  removeCover?: boolean;
};

export type UpdateAdminProjectReportResponse = {
  item: AdminProjectReport;
};

/** `GET /projects/readme?repo=`: README of a public repository, links made absolute. */
export type ProjectReadmeResponse = {
  markdown: string;
  /** Path in the repository, for example `README.md`. */
  path: string;
  htmlUrl: string;
};

/** `GET /projects/suggestions`: whether the AI help of the form can be offered (slice 20). */
export type ProjectSuggestionsAvailabilityResponse = {
  available: boolean;
};

/** `POST /projects/suggestions`: a summary and skills, from the description. Nothing is saved. */
export type SuggestProjectBody = {
  /** 100 to 20,000 characters. */
  text: string;
  locale: "fr" | "en";
};

export type SuggestProjectResponse = {
  /** Null when the text says too little. */
  summary: string | null;
  /** Active skills of the catalogue, 10 at most. */
  skillIds: string[];
};
