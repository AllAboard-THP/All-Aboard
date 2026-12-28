/**
 * Checks of the projects' repositories (Docs/product/projects.md, slices 14 and
 * 15): what GitHub says of each one, and the link of each team member with it.
 */
import { and, asc, eq, inArray, isNotNull, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import type { RepoCheckReason } from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import {
  githubAccounts,
  projectContributors,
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
import { contributedProjectIds } from "../lib/project-team.js";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const CHECK_EVERY_MS = 7 * DAY_MS;
/**
 * A badge goes at the second failure in a row, to tell a mistake from a change.
 * A check made sooner than this after the first one does not count: someone
 * clicked "Check again", or joined the team.
 */
export const RECHECK_AFTER_MS = DAY_MS;
/** GitHub did not answer. Also how long a check is reserved for one worker. */
const RETRY_AFTER_MS = HOUR_MS;
/** `nextCheckAt` of a project someone is waiting for: before anything else that is due. */
const FIRST = new Date(0);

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

/** The member connected GitHub: the projects of their teams go first in the queue. */
export async function queueMemberProjects(tx: Tx, userId: string): Promise<void> {
  await queueProjects(
    tx,
    or(eq(projects.ownerId, userId), inArray(projects.id, contributedProjectIds(tx, userId)))!,
  );
}

/** The member joined the team. Without a GitHub account there is nothing to check. */
export async function queueNewContributor(
  tx: Tx,
  projectId: string,
  userId: string,
): Promise<void> {
  const [account] = await tx
    .select({ id: githubAccounts.githubId })
    .from(githubAccounts)
    .where(eq(githubAccounts.userId, userId));
  if (account) await queueProjects(tx, eq(projects.id, projectId));
}

async function queueProjects(tx: Tx, which: SQL): Promise<void> {
  const found = await tx
    .select({ projectId: projects.id })
    .from(projects)
    .where(and(which, isNotNull(projects.githubRepoUrl), isNull(projects.deletedAt)));
  if (found.length === 0) return;
  const first = { nextCheckAt: FIRST };
  await tx
    .insert(projectRepositories)
    .values(found.map((one) => ({ ...one, ...first })))
    .onConflictDoUpdate({ target: projectRepositories.projectId, set: first });
}

/** The owner and the co-contributors who accepted, with the GitHub account of those who have one. */
function loadTeamAccounts(db: Pick<AppDatabase, "select">, projectId: string) {
  return db
    .select({
      userId: githubAccounts.userId,
      githubId: githubAccounts.githubId,
      login: githubAccounts.login,
    })
    .from(githubAccounts)
    .where(
      or(
        inArray(
          githubAccounts.userId,
          db.select({ id: projects.ownerId }).from(projects).where(eq(projects.id, projectId)),
        ),
        inArray(
          githubAccounts.userId,
          db
            .select({ id: projectContributors.userId })
            .from(projectContributors)
            .where(
              and(
                eq(projectContributors.projectId, projectId),
                eq(projectContributors.status, "accepted"),
              ),
            ),
        ),
      ),
    );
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

type ProofState = Omit<ProofRow, "projectId" | "userId">;

const isTooSoon = (firstFailureAt: Date, now: Date) =>
  now.getTime() - firstFailureAt.getTime() < RECHECK_AFTER_MS;

/** What to store for a member, from the last result and the one before. */
export function nextProof(previous: ProofState | null, finding: Finding, now: Date): ProofState {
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
  if (previous?.kind && failures === 1) {
    return { ...previous, failures, failureReason: finding.reason, checkedAt: now };
  }
  // The first failure keeps its date, and the badge its day.
  if (previous?.kind && isTooSoon(previous.checkedAt, now)) return previous;
  return {
    kind: null,
    commitCount: null,
    verifiedAt: null,
    failures,
    failureReason: finding.reason,
    checkedAt: now,
  };
}

/**
 * What to store about the repository. One missing answer can be a mistake: the
 * information stays until the second, like the badges.
 */
function nextFacts(
  previous: typeof projectRepositories.$inferSelect | undefined,
  repository: GithubRepository | null,
  now: Date,
) {
  if (repository) {
    return {
      githubRepoId: repository.id,
      fullName: repository.fullName,
      forkOf: repository.forkOf,
      language: repository.language,
      license: repository.license,
      pushedAt: repository.pushedAt,
      archived: repository.archived,
      failures: 0,
      checkedAt: now,
    };
  }
  const failures = (previous?.failures ?? 0) + 1;
  if (previous?.fullName) {
    if (failures === 1) return { failures, checkedAt: now };
    if (previous.checkedAt && isTooSoon(previous.checkedAt, now)) {
      return { failures: previous.failures, checkedAt: previous.checkedAt };
    }
  }
  return {
    // The id stays: another repository here later is still another one.
    fullName: null,
    forkOf: null,
    language: null,
    license: null,
    pushedAt: null,
    archived: false,
    failures,
    checkedAt: now,
  };
}

/**
 * Reads GitHub, then stores the result for the whole team. Nothing is stored
 * when GitHub does not answer for one of them.
 */
export async function checkProjectRepository(
  db: AppDatabase,
  client: GithubClient,
  projectId: string,
): Promise<RepoCheckOutcome> {
  const now = new Date();
  const [row] = await db
    .select({ url: projects.githubRepoUrl })
    .from(projects)
    .where(and(eq(projects.id, projectId), isNull(projects.deletedAt)));
  const ref = row?.url ? parseGithubRepoUrl(row.url) : null;
  if (!row || !ref) return "not_linked";
  const accounts = await loadTeamAccounts(db, projectId);

  const answer = await client.readRepository(ref);
  if (answer.status === "unavailable" || answer.status === "rate_limited") return answer.status;
  const repository = answer.status === "ok" ? answer.value : null;
  const links = new Map<string, { githubId: number; finding: Finding; login?: string }>();
  const found = await Promise.all(
    accounts.map(async (account) => ({ account, link: await findLink(client, repository, account) })),
  );
  for (const { account, link } of found) {
    if (typeof link === "string") return link;
    links.set(account.userId, { githubId: account.githubId, ...link });
  }

  await db.transaction(async (tx) => {
    const [project] = await tx
      .select({ url: projects.githubRepoUrl })
      .from(projects)
      .where(and(eq(projects.id, projectId), isNull(projects.deletedAt)))
      // Waits for a change of team. Not `update`: connecting GitHub must be able to
      // queue this project while it holds the account read below.
      .for("no key update");
    // Changed while GitHub was answering: this result is about something else.
    if (project?.url !== row.url) return;
    // Who left the team or disconnected meanwhile has no proof to store.
    const team = await loadTeamAccounts(tx, projectId)
      .orderBy(asc(githubAccounts.userId))
      .for("update");

    const [known] = await tx
      .select()
      .from(projectRepositories)
      .where(eq(projectRepositories.projectId, projectId));
    if (repository && known?.githubRepoId && known.githubRepoId !== repository.id) {
      // A freed name taken by someone else, or a repository made again.
      await tx.delete(projectRepoProofs).where(eq(projectRepoProofs.projectId, projectId));
    }
    const proofs = new Map(
      (
        await tx.select().from(projectRepoProofs).where(eq(projectRepoProofs.projectId, projectId))
      ).map((proof) => [proof.userId, proof]),
    );

    let next = now.getTime() + CHECK_EVERY_MS;
    /** A day after the first failure, the second check decides. */
    const recheck = (failedAt: Date) => {
      next = Math.min(next, failedAt.getTime() + RECHECK_AFTER_MS);
    };
    for (const account of team) {
      const link = links.get(account.userId);
      if (!link || link.githubId !== account.githubId) continue;
      const { userId } = account;
      const proof = nextProof(proofs.get(userId) ?? null, link.finding, now);
      if (proof.kind && proof.failures > 0) recheck(proof.checkedAt);
      await tx
        .insert(projectRepoProofs)
        .values({ ...proof, projectId, userId })
        .onConflictDoUpdate({
          target: [projectRepoProofs.projectId, projectRepoProofs.userId],
          set: proof,
        });
      if (link.login && link.login !== account.login) {
        await tx
          .update(githubAccounts)
          .set({ login: link.login })
          .where(eq(githubAccounts.userId, userId));
      }
    }

    const facts = nextFacts(known, repository, now);
    if (!repository && facts.fullName === undefined) recheck(facts.checkedAt);
    const nextCheckAt = new Date(next);
    await tx
      .insert(projectRepositories)
      .values({ projectId, ...facts, nextCheckAt })
      .onConflictDoUpdate({
        target: projectRepositories.projectId,
        set: {
          ...facts,
          // Queued again while GitHub was answering: for someone this check did not see.
          nextCheckAt: sql`case when ${projectRepositories.nextCheckAt} = ${FIRST.toISOString()}::timestamptz
            then ${projectRepositories.nextCheckAt} else ${nextCheckAt.toISOString()}::timestamptz end`,
        },
      });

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

/**
 * Takes the project out of the queue for this check, so that two servers never
 * check the same one during a deployment. If GitHub does not answer, it is also
 * when to try again. False: another server has it.
 */
async function reserve(db: AppDatabase, projectId: string, onlyDue: boolean): Promise<boolean> {
  const lease = { nextCheckAt: new Date(Date.now() + RETRY_AFTER_MS) };
  const taken = await db
    .insert(projectRepositories)
    .values({ projectId, ...lease })
    .onConflictDoUpdate({
      target: projectRepositories.projectId,
      set: lease,
      ...(onlyDue ? { setWhere: lte(projectRepositories.nextCheckAt, new Date()) } : {}),
    })
    .returning({ id: projectRepositories.projectId });
  return taken.length > 0;
}

/** "Check again": a member of the team does not wait for the weekly check. */
export async function checkProjectNow(
  db: AppDatabase,
  client: GithubClient,
  projectId: string,
): Promise<RepoCheckOutcome> {
  await reserve(db, projectId, false);
  return checkProjectRepository(db, client, projectId);
}

/**
 * Projects checked at each run. GitHub allows 5,000 requests per hour, and a
 * project takes one, plus two per member who connected GitHub. Many full teams
 * at once can go over: the checks then pause.
 */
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
    if (!(await reserve(db, id, true))) continue;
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
