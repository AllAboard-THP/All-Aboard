/**
 * Checks of the projects' repositories (Docs/product/projects.md, slice 14):
 * what GitHub says of each one, and the link of the project's owner with it.
 */
import { and, asc, eq, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import type { RepoCheckReason } from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import {
  githubAccounts,
  projectRepoProofs,
  projectRepositories,
  projects,
} from "../db/schema.js";
import {
  createGithubClient,
  getGithubConfig,
  type GithubClient,
  type GithubRepository,
} from "../lib/github-api.js";
import { parseGithubRepoUrl } from "../lib/github-readme.js";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** A badge goes after this many checks in a row that did not confirm it. */
export const FAILURES_BEFORE_REMOVAL = 2;
const CHECK_EVERY_MS = 7 * DAY_MS;
/** After a first failure, to tell a mistake from a change. */
const RECHECK_AFTER_MS = DAY_MS;
/** GitHub did not answer. Also how long a check is reserved for one worker. */
const RETRY_AFTER_MS = HOUR_MS;

type Tx = Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];
type ProofRow = typeof projectRepoProofs.$inferSelect;

type Finding =
  | { kind: "owner" | "contributor"; commitCount: number | null }
  | { kind: null; reason: RepoCheckReason };

export type RepoCheckOutcome = "checked" | "unavailable" | "rate_limited" | "not_linked";

/** The repository changed: nothing known about the old one holds. Checked again soon. */
export async function resetProjectRepository(tx: Tx, projectId: string): Promise<void> {
  await tx.delete(projectRepoProofs).where(eq(projectRepoProofs.projectId, projectId));
  await tx.delete(projectRepositories).where(eq(projectRepositories.projectId, projectId));
}

/** The member connected GitHub: their projects go first in the queue. */
export async function queueMemberProjects(tx: Tx, userId: string): Promise<void> {
  const own = await tx
    .select({ projectId: projects.id })
    .from(projects)
    .where(
      and(
        eq(projects.ownerId, userId),
        isNotNull(projects.githubRepoUrl),
        isNull(projects.deletedAt),
      ),
    );
  if (own.length === 0) return;
  // Before anything else that is due: someone is waiting.
  const first = { nextCheckAt: new Date(0) };
  await tx
    .insert(projectRepositories)
    .values(own.map((one) => ({ ...one, ...first })))
    .onConflictDoUpdate({ target: projectRepositories.projectId, set: first });
}

/** Link of one member with the repository, or null when GitHub does not answer. */
async function findLink(
  client: GithubClient,
  repository: GithubRepository | null,
  account: { githubId: number },
): Promise<{ finding: Finding; login?: string } | "unavailable" | "rate_limited"> {
  if (!repository) return { finding: { kind: null, reason: "repository_missing" } };
  if (repository.ownerId === account.githubId && repository.forkOf === null) {
    return { finding: { kind: "owner", commitCount: null } };
  }
  const login = await client.readLogin(account.githubId);
  if (login.status === "gone") return { finding: { kind: null, reason: "account_missing" } };
  if (login.status !== "ok") return login.status;
  const commits = await client.countCommits(repository.fullName, login.value);
  if (commits.status === "gone") {
    return { finding: { kind: null, reason: "repository_missing" }, login: login.value };
  }
  if (commits.status !== "ok") return commits.status;
  return {
    login: login.value,
    finding:
      commits.value > 0 ? { kind: "contributor", commitCount: commits.value }
      : {
          kind: null,
          reason:
            repository.ownerId === account.githubId ? "fork_without_commits" : "no_commits",
        },
  };
}

/** What to store for a member, from the last result and the one before. */
export function nextProof(
  previous: Pick<ProofRow, "kind" | "commitCount" | "verifiedAt" | "failures"> | null,
  finding: Finding,
  now: Date,
): Omit<ProofRow, "projectId" | "userId"> {
  if (finding.kind) {
    return {
      kind: finding.kind,
      commitCount: finding.commitCount,
      verifiedAt: previous?.kind === finding.kind ? previous.verifiedAt : now,
      failures: 0,
      failureReason: null,
      checkedAt: now,
    };
  }
  const failures = (previous?.failures ?? 0) + 1;
  const keep = Boolean(previous?.kind) && failures < FAILURES_BEFORE_REMOVAL;
  return {
    kind: keep ? previous!.kind : null,
    commitCount: keep ? previous!.commitCount : null,
    verifiedAt: keep ? previous!.verifiedAt : null,
    failures,
    failureReason: finding.reason,
    checkedAt: now,
  };
}

/** Reads GitHub, then stores the result. Nothing is stored when GitHub does not answer. */
export async function checkProjectRepository(
  db: AppDatabase,
  client: GithubClient,
  projectId: string,
  /** `byOwner`: "Check again", which must not use up the day left to a failing badge. */
  options: { byOwner?: boolean } = {},
): Promise<RepoCheckOutcome> {
  const now = new Date();
  const [row] = await db
    .select({
      url: projects.githubRepoUrl,
      ownerId: projects.ownerId,
      githubId: githubAccounts.githubId,
    })
    .from(projects)
    .leftJoin(githubAccounts, eq(githubAccounts.userId, projects.ownerId))
    .where(and(eq(projects.id, projectId), isNull(projects.deletedAt)));
  const ref = row?.url ? parseGithubRepoUrl(row.url) : null;
  if (!row || !ref) return "not_linked";

  const answer = await client.readRepository(ref);
  if (answer.status === "unavailable" || answer.status === "rate_limited") return answer.status;
  const repository = answer.status === "ok" ? answer.value : null;
  const link =
    row.githubId === null ? null : (
      await findLink(client, repository, { githubId: row.githubId })
    );
  if (link === "unavailable" || link === "rate_limited") return link;

  await db.transaction(async (tx) => {
    const [project] = await tx
      .select({ url: projects.githubRepoUrl })
      .from(projects)
      .where(and(eq(projects.id, projectId), isNull(projects.deletedAt)))
      .for("update");
    // Changed while GitHub was answering: this result is about something else.
    if (project?.url !== row.url) return;

    const [known] = await tx
      .select()
      .from(projectRepositories)
      .where(eq(projectRepositories.projectId, projectId));
    if (repository && known?.githubRepoId && known.githubRepoId !== repository.id) {
      // A freed name taken by someone else, or a repository made again.
      await tx.delete(projectRepoProofs).where(eq(projectRepoProofs.projectId, projectId));
    }

    let retry = false;
    if (link) {
      const [account] = await tx
        .select({ githubId: githubAccounts.githubId, login: githubAccounts.login })
        .from(githubAccounts)
        .where(eq(githubAccounts.userId, row.ownerId))
        .for("share");
      // Disconnected meanwhile: no proof to store.
      if (account?.githubId === row.githubId) {
        const [previous] = await tx
          .select()
          .from(projectRepoProofs)
          .where(
            and(
              eq(projectRepoProofs.projectId, projectId),
              eq(projectRepoProofs.userId, row.ownerId),
            ),
          );
        if (options.byOwner && previous?.kind && previous.failures > 0 && !link.finding.kind) {
          return;
        }
        const proof = nextProof(previous ?? null, link.finding, now);
        retry = proof.kind !== null && proof.failures > 0;
        await tx
          .insert(projectRepoProofs)
          .values({ projectId, userId: row.ownerId, ...proof })
          .onConflictDoUpdate({
            target: [projectRepoProofs.projectId, projectRepoProofs.userId],
            set: proof,
          });
        if (link.login && link.login !== account.login) {
          await tx
            .update(githubAccounts)
            .set({ login: link.login })
            .where(eq(githubAccounts.userId, row.ownerId));
        }
      }
    }

    const failures = repository ? 0 : (known?.failures ?? 0) + 1;
    // One missing answer can be a mistake: the information stays until the next.
    retry ||= !repository && failures < FAILURES_BEFORE_REMOVAL && Boolean(known?.githubRepoId);
    const facts =
      repository ?
        {
          githubRepoId: repository.id,
          fullName: repository.fullName,
          forkOf: repository.forkOf,
          language: repository.language,
          license: repository.license,
          pushedAt: repository.pushedAt,
          archived: repository.archived,
        }
      : failures >= FAILURES_BEFORE_REMOVAL ?
        // The id stays: another repository here later is still another one.
        {
          fullName: null,
          forkOf: null,
          language: null,
          license: null,
          pushedAt: null,
          archived: false,
        }
      : {};
    const values = {
      ...facts,
      failures,
      checkedAt: now,
      nextCheckAt: new Date(now.getTime() + (retry ? RECHECK_AFTER_MS : CHECK_EVERY_MS)),
    };
    await tx
      .insert(projectRepositories)
      .values({ projectId, ...values })
      .onConflictDoUpdate({ target: projectRepositories.projectId, set: values });

    // Renamed or moved: the link follows, before someone takes the old name.
    if (repository && repository.fullName.toLowerCase() !== `${ref.owner}/${ref.repo}`.toLowerCase()) {
      await tx
        .update(projects)
        .set({ githubRepoUrl: `https://github.com/${repository.fullName}` })
        .where(eq(projects.id, projectId));
    }
  });
  return "checked";
}

/** Projects checked at each run: three requests each at most, under 5,000 per hour. */
const BATCH = 5;
const POLL_MS = 15_000;
const PAUSE_MS = 10 * 60 * 1000;

/** Checks what is due. Returns how many, and whether GitHub asked to slow down. */
export async function runDueRepositoryChecks(
  db: AppDatabase,
  client: GithubClient,
  options: { limit?: number; onlyProjects?: string[] } = {},
): Promise<{ checked: number; rateLimited: boolean }> {
  const now = new Date();
  // A project without a row has never been checked.
  const due = await db
    .select({ id: projects.id })
    .from(projects)
    .leftJoin(projectRepositories, eq(projectRepositories.projectId, projects.id))
    .where(
      and(
        isNotNull(projects.githubRepoUrl),
        isNull(projects.deletedAt),
        or(isNull(projectRepositories.projectId), lte(projectRepositories.nextCheckAt, now)),
        options.onlyProjects ? inArray(projects.id, options.onlyProjects) : undefined,
      ),
    )
    .orderBy(asc(sql`coalesce(${projectRepositories.nextCheckAt}, ${projects.createdAt})`))
    .limit(options.limit ?? BATCH);

  let checked = 0;
  for (const { id } of due) {
    // Reserved, so that two servers never check the same one during a deployment.
    // If GitHub does not answer, it is also when to try again.
    const lease = { nextCheckAt: new Date(Date.now() + RETRY_AFTER_MS) };
    const [mine] = await db
      .insert(projectRepositories)
      .values({ projectId: id, ...lease })
      .onConflictDoUpdate({
        target: projectRepositories.projectId,
        set: lease,
        setWhere: lte(projectRepositories.nextCheckAt, new Date()),
      })
      .returning({ id: projectRepositories.projectId });
    if (!mine) continue;
    const outcome = await checkProjectRepository(db, client, id);
    if (outcome === "rate_limited") return { checked, rateLimited: true };
    if (outcome === "checked") checked += 1;
  }
  return { checked, rateLimited: false };
}

/** Background checks. Off without the GitHub OAuth app. */
export function startRepositoryChecks(db: AppDatabase): { stop: () => void } | null {
  const config = getGithubConfig();
  if (!config) return null;
  const client = createGithubClient(config);
  let running = false;
  let pausedUntil = 0;
  const tick = async () => {
    if (running || Date.now() < pausedUntil) return;
    running = true;
    try {
      const { rateLimited } = await runDueRepositoryChecks(db, client);
      if (rateLimited) {
        pausedUntil = Date.now() + PAUSE_MS;
        console.warn("repository checks: GitHub rate limit, paused for 10 minutes");
      }
    } catch (error) {
      console.error("repository checks failed", error);
    } finally {
      running = false;
    }
  };
  void tick();
  const timer = setInterval(() => void tick(), POLL_MS);
  timer.unref?.();
  return { stop: () => clearInterval(timer) };
}
