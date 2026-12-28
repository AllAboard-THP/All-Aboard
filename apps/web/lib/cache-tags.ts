/**
 * Tags of the API reads that the web keeps in the Next.js data cache.
 * A BFF route that changes this data clears its tags (`lib/bff-relay.ts`), so
 * members see their change on the next page instead of a minute later.
 */
export const CACHE_TAGS = {
  /** Feed, subject feeds and help request pages. */
  helpRequests: "help-requests",
  /** Projects in the feed (projects.md, slice 18). */
  projects: "projects",
  /** Published resources: list and pages. */
  resources: "resources",
  /** Subjects, with their number of help requests. */
  subjects: "subjects",
} as const;

export type CacheTag = (typeof CACHE_TAGS)[keyof typeof CACHE_TAGS];
