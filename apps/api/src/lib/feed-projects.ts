/**
 * Projects in the feed (Docs/product/projects.md, slices 18 and 19): one line each, for
 * its latest news. Computed on read from what is stored, no event table.
 */
import { and, count, desc, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { unionAll } from "drizzle-orm/pg-core";
import type { FeedProject } from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import { helpRequests, projects } from "../db/schema.js";
import { buildFeedConditions, contains } from "./feed-query.js";
import { loadNewestOpenSpots, newestOpenSpotDate } from "./project-spots.js";
import { latestUpdateDate, loadLatestUpdates } from "./project-updates.js";
import { loadProjects } from "./projects-query.js";
import type { FeedQueryParams } from "./schemas.js";

export type FeedEntry = { kind: "request" | "project"; id: string };

function projectConditions(params: FeedQueryParams): SQL {
  const pattern = contains(params.q ?? "");
  return and(
    isNull(projects.deletedAt),
    params.q ? or(ilike(projects.title, pattern), ilike(projects.summary, pattern)) : undefined,
  )!;
}

export async function countFeedProjects(db: AppDatabase, params: FeedQueryParams): Promise<number> {
  const [row] = await db.select({ value: count() }).from(projects).where(projectConditions(params));
  return row?.value ?? 0;
}

/** One page of the feed, requests and projects sorted together, newest first. */
export async function fetchFeedEntries(
  db: AppDatabase,
  params: FeedQueryParams,
): Promise<FeedEntry[]> {
  // `greatest` skips nulls: with neither spot nor update, the creation is the news.
  const newsDate = sql`greatest(${projects.createdAt}, ${newestOpenSpotDate}, ${latestUpdateDate})`;
  const ofProjects = db
    .select({
      kind: sql<FeedEntry["kind"]>`'project'`.as("kind"),
      id: projects.id,
      date: sql`${newsDate}`.as("date"),
    })
    .from(projects)
    .where(projectConditions(params));
  const ofRequests = db
    .select({
      kind: sql<FeedEntry["kind"]>`'request'`.as("kind"),
      id: helpRequests.id,
      date: sql`${helpRequests.createdAt}`.as("date"),
    })
    .from(helpRequests)
    .where(buildFeedConditions(params));
  const order = [desc(sql`"date"`), desc(sql`"id"`)];
  const rows =
    params.type === "projects" ?
      await ofProjects.orderBy(...order).limit(params.limit).offset(params.offset)
    : await unionAll(ofProjects, ofRequests)
        .orderBy(...order)
        .limit(params.limit)
        .offset(params.offset);
  return rows.map(({ kind, id }) => ({ kind, id }));
}

/** The lines of these projects, newest first. */
export async function loadFeedProjects(db: AppDatabase, ids: string[]): Promise<FeedProject[]> {
  if (ids.length === 0) return [];
  const [items, spots, updates] = await Promise.all([
    loadProjects(db, { where: inArray(projects.id, ids), limit: ids.length }),
    loadNewestOpenSpots(db, ids),
    loadLatestUpdates(db, ids),
  ]);
  return items
    .map(({ id, title, summary, skills, voteCount, lookingForHelp, openSpots, ...project }) => {
      const spot = spots.get(id);
      const update = updates.get(id);
      const news: FeedProject["news"][] = [
        { kind: "created", text: summary, date: project.createdAt, person: project.owner },
      ];
      if (spot) {
        const date = spot.createdAt.toISOString();
        news.push({ kind: "spot", text: spot.title, date, person: project.owner });
      }
      if (update) {
        const date = update.createdAt.toISOString();
        news.push({ kind: "update", text: update.body, date, person: update.author });
      }
      return {
        project: { id, title, skills, voteCount, lookingForHelp, openSpots },
        news: news.reduce((latest, one) => (one.date > latest.date ? one : latest)),
      };
    })
    .sort((a, b) => b.news.date.localeCompare(a.news.date));
}
