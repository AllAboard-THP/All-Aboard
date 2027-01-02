/** Read side of the verified repositories (Docs/product/projects.md, slices 14 and 15). */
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
} from "../db/schema.js";
import { getGithubConfig } from "./github-api.js";

export type RepoProofs = { of(projectId: string, userId: string): { repoProof?: RepoProof } };

/** Proof of each team member, to spread on what shows them. Empty when the feature is off. */
export async function loadRepoProofs(db: AppDatabase, projectIds: string[]): Promise<RepoProofs> {
  const rows =
    projectIds.length === 0 || !getGithubConfig() ?
      []
    : await db
        .select()
        .from(projectRepoProofs)
        .where(
          and(
            inArray(projectRepoProofs.projectId, projectIds),
            isNotNull(projectRepoProofs.kind),
          ),
        );
  const byMember = new Map(rows.map((row) => [`${row.projectId} ${row.userId}`, row]));
  return {
    of(projectId, userId) {
      const proof = byMember.get(`${projectId} ${userId}`);
      if (!proof) return {};
      return {
        repoProof: {
          kind: proof.kind!,
          ...(proof.commitCount ? { commitCount: proof.commitCount } : {}),
          verifiedAt: (proof.verifiedAt ?? proof.checkedAt).toISOString(),
        },
      };
    },
  };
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

/** What a member of the team reads about their own proof. */
export async function loadRepoCheck(
  db: AppDatabase,
  projectId: string,
  userId: string,
): Promise<ProjectRepoCheck | null> {
  if (!getGithubConfig()) return null;
  const [account] = await db
    .select({ id: githubAccounts.githubId })
    .from(githubAccounts)
    .where(eq(githubAccounts.userId, userId));
  if (!account) return { status: "not_connected" };
  const [proof] = await db
    .select()
    .from(projectRepoProofs)
    .where(
      and(eq(projectRepoProofs.projectId, projectId), eq(projectRepoProofs.userId, userId)),
    );
  if (!proof) return { status: "pending" };
  if (!proof.failureReason) return { status: "verified" };
  return {
    status: proof.kind ? "failing" : "none",
    reason: proof.failureReason as RepoCheckReason,
  };
}
