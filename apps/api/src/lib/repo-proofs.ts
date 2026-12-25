/** Read side of the verified repositories (Docs/product/projects.md, slice 14). */
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import type {
  ProjectRepoCheck,
  ProjectRepository,
  RepoCheckReason,
  RepoProof,
} from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import {
  githubAccounts,
  projectRepoProofs,
  projectRepositories,
  projects,
} from "../db/schema.js";
import { getGithubConfig } from "./github-api.js";

/** Badge of each project's owner. Empty when the feature is off. */
export async function loadRepoProofs(
  db: AppDatabase,
  projectIds: string[],
): Promise<Map<string, RepoProof>> {
  if (projectIds.length === 0 || !getGithubConfig()) return new Map();
  const rows = await db
    .select({ proof: projectRepoProofs })
    .from(projectRepoProofs)
    .innerJoin(
      projects,
      and(
        eq(projects.id, projectRepoProofs.projectId),
        eq(projects.ownerId, projectRepoProofs.userId),
      ),
    )
    .where(
      and(inArray(projectRepoProofs.projectId, projectIds), isNotNull(projectRepoProofs.kind)),
    );
  return new Map(
    rows.map(({ proof }) => [
      proof.projectId,
      {
        kind: proof.kind!,
        ...(proof.commitCount ? { commitCount: proof.commitCount } : {}),
        verifiedAt: (proof.verifiedAt ?? proof.checkedAt).toISOString(),
      },
    ]),
  );
}

export async function loadRepositories(
  db: AppDatabase,
  projectIds: string[],
): Promise<Map<string, ProjectRepository>> {
  if (projectIds.length === 0 || !getGithubConfig()) return new Map();
  const rows = await db
    .select()
    .from(projectRepositories)
    .where(
      and(
        inArray(projectRepositories.projectId, projectIds),
        isNotNull(projectRepositories.fullName),
      ),
    );
  return new Map(
    rows.map((row) => [
      row.projectId,
      {
        fullName: row.fullName!,
        ...(row.forkOf ? { forkOf: row.forkOf } : {}),
        ...(row.language ? { language: row.language } : {}),
        ...(row.license ? { license: row.license } : {}),
        ...(row.pushedAt ? { lastActivityAt: row.pushedAt.toISOString() } : {}),
        ...(row.archived ? { archived: true } : {}),
      },
    ]),
  );
}

/** What the owner reads about their own proof. */
export async function loadRepoCheck(
  db: AppDatabase,
  project: { id: string; ownerId: string },
): Promise<ProjectRepoCheck | null> {
  if (!getGithubConfig()) return null;
  const [account] = await db
    .select({ id: githubAccounts.githubId })
    .from(githubAccounts)
    .where(eq(githubAccounts.userId, project.ownerId));
  if (!account) return { status: "not_connected" };
  const [proof] = await db
    .select()
    .from(projectRepoProofs)
    .where(
      and(
        eq(projectRepoProofs.projectId, project.id),
        eq(projectRepoProofs.userId, project.ownerId),
      ),
    );
  if (!proof) return { status: "pending" };
  if (!proof.failureReason) return { status: "verified" };
  return {
    status: proof.kind ? "failing" : "none",
    reason: proof.failureReason as RepoCheckReason,
  };
}
