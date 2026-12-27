import type { FastifyInstance } from "fastify";
import type { FeedResponse } from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import {
  countFeedProjects,
  fetchFeedEntries,
  loadFeedProjects,
  type FeedEntry,
} from "../lib/feed-projects.js";
import {
  countFeedItems,
  fetchFeedRows,
  fetchFeedRowsById,
  fetchUnansweredRows,
  resolveSubjectIdBySlug,
} from "../lib/feed-query.js";
import { rowToHelpRequest } from "../lib/mappers.js";
import { loadRequestProjects } from "../lib/project-help.js";
import { parseFeedQuery, type FeedQueryParams } from "../lib/schemas.js";
import { authorProfileFor, loadAuthorProfiles } from "../services/user-profile.js";

async function requestsPage(db: AppDatabase, params: FeedQueryParams, subjectId?: string | null) {
  const [rows, total] = await Promise.all([
    fetchFeedRows(db, params, subjectId),
    countFeedItems(db, params, subjectId),
  ]);
  return { rows, total, projects: undefined };
}

/** With the projects (slice 18): the page is cut from both, sorted together. */
async function mixedPage(db: AppDatabase, params: FeedQueryParams) {
  const [entries, requests, projects] = await Promise.all([
    fetchFeedEntries(db, params),
    params.type === "all" ? countFeedItems(db, params) : 0,
    countFeedProjects(db, params),
  ]);
  const ids = (kind: FeedEntry["kind"]) =>
    entries.filter((entry) => entry.kind === kind).map((entry) => entry.id);
  const [rows, items] = await Promise.all([
    fetchFeedRowsById(db, ids("request")),
    loadFeedProjects(db, ids("project")),
  ]);
  return { rows, total: requests + projects, projects: items };
}

export function registerFeedRoutes(
  app: FastifyInstance,
  db: AppDatabase | null,
) {
  app.get("/feed", async (request, reply): Promise<FeedResponse | void> => {
    if (!db) {
      return reply.code(503).send({ error: "database_unavailable" });
    }

    const params = parseFeedQuery(request.query as Record<string, unknown>);

    let subjectId: string | null | undefined;
    if (params.subjectSlug) {
      subjectId = await resolveSubjectIdBySlug(db, params.subjectSlug);
      if (!subjectId) {
        return {
          items: [],
          pagination: { page: params.page, limit: params.limit, total: 0 },
        };
      }
    }

    const { rows, total, projects } =
      params.type === "requests" ?
        await requestsPage(db, params, subjectId)
      : await mixedPage(db, params);

    const authorProfiles = await loadAuthorProfiles(
      db,
      rows.map(({ helpRequest }) => helpRequest.authorId),
    );
    const requestProjects = await loadRequestProjects(
      db,
      rows.map(({ helpRequest }) => helpRequest.projectId),
    );

    const response: FeedResponse = {
      items: rows.map(({ helpRequest, subject }) =>
        rowToHelpRequest(
          helpRequest,
          subject,
          authorProfileFor(authorProfiles, helpRequest.authorId),
          requestProjects.get(helpRequest.projectId ?? ""),
        ),
      ),
      pagination: {
        page: params.page,
        limit: params.limit,
        total,
      },
      ...(projects ? { projects } : {}),
    };

    if (params.includeWidgets) {
      const unansweredRows = await fetchUnansweredRows(db);
      const unansweredProfiles = await loadAuthorProfiles(
        db,
        unansweredRows.map(({ helpRequest }) => helpRequest.authorId),
      );
      response.widgets = {
        unanswered: unansweredRows.map(({ helpRequest, subject }) =>
          rowToHelpRequest(
            helpRequest,
            subject,
            authorProfileFor(unansweredProfiles, helpRequest.authorId),
          ),
        ),
      };
    }

    return response;
  });
}
