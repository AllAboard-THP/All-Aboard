import type { FeedProject, FeedResponse, HelpRequest } from "@allaboard/types";

export type FeedEntry =
  | { kind: "request"; date: string; request: HelpRequest }
  | { kind: "project"; date: string; project: FeedProject };

/** One page of the feed in its order: the API sends requests and projects apart (slice 18). */
export function feedEntries({ items, projects = [] }: FeedResponse): FeedEntry[] {
  const entries: FeedEntry[] = [
    ...items.map((request) => ({ kind: "request" as const, date: request.createdAt, request })),
    ...projects.map((project) => ({ kind: "project" as const, date: project.news.date, project })),
  ];
  return entries.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}
