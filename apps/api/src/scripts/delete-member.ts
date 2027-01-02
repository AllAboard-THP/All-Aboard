/**
 * Erases a member, their content and their files (Docs/deployment/runbooks/delete-member.md).
 *
 *   node /app/apps/api/dist/scripts/delete-member.js <id, profile address or email>  # says what would go
 *   node /app/apps/api/dist/scripts/delete-member.js <id> --delete                   # erases, for good
 *
 * In the API container, with the full path: the terminal of Dokploy opens in `/`. It
 * needs `DATABASE_URL`, and the same `MESSAGE_MEDIA_STORAGE` and `S3_*` variables as
 * the API to find the files.
 */
import { createDb, createPool } from "../db/client.js";
import { verifyMessageMediaStorageAccess } from "../lib/media-storage/index.js";
import { deleteMember, findMemberId, MemberDeletionRefused } from "../services/delete-member.js";

const LABELS = {
  requests: "help requests",
  replies: "replies",
  messages: "messages",
  resources: "resources",
  projects: "projects",
  missions: "missions",
  missionApplications: "applications to missions",
  plusOnesGiven: "+1s given to others",
  repliesToTheirRequests: "replies to their requests",
  messagesWrittenToThem: "messages written to them",
  applicationsToTheirMissions: "applications to their missions",
  missionsTheyValidated: "missions validated by them, gone from the profiles of others",
  contributorsOfTheirProjects: "contributors of their projects",
} as const;

function list(counts: Record<string, number>): string {
  const lines = Object.entries(counts)
    .filter(([, count]) => count > 0)
    .map(([name, count]) => `  ${String(count).padStart(5)}  ${LABELS[name as keyof typeof LABELS]}`);
  return lines.length > 0 ? lines.join("\n") : "      0";
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const erase = args.includes("--delete");
  const [target, ...rest] = args.filter((arg) => arg !== "--delete");
  if (!target || rest.length > 0 || target.startsWith("-")) {
    throw new MemberDeletionRefused("Usage: delete-member <id, profile address or email> [--delete]");
  }
  const pool = createPool();
  if (!pool) throw new MemberDeletionRefused("DATABASE_URL is unset.");
  try {
    const db = createDb(pool);
    const id = await findMemberId(db, target);
    if (!id) throw new MemberDeletionRefused("No member matches.");
    // Someone has read the list of the dry run, which gives this id.
    if (erase && target.trim().toLowerCase() !== id) {
      throw new MemberDeletionRefused("With --delete, give the id of the member, as the dry run shows it.");
    }
    if (erase) await verifyMessageMediaStorageAccess();

    const result = await deleteMember(db, id, { dryRun: !erase });
    const { own, others, files, openReports, member } = result;
    console.log(`${erase ? "Deleted" : "Would delete"}: ${member.displayName} (${member.id})`);
    console.log(`\nTheir content:\n${list(own)}`);
    console.log(`\nContent of other people that goes with it:\n${list(others)}`);
    console.log(
      `\nFiles: profile photo if any, ${files.covers} project cover(s), ${files.messages} chat file(s)`,
    );
    if (openReports > 0) {
      console.log(`\nWARNING: ${openReports} open report(s) involve this member. Handle them first.`);
    }
    if (!erase) {
      console.log(
        "\nNothing was deleted. To erase for good:\n" +
          // The path it was started with: the right one wherever the terminal is.
          `  node ${process.argv[1]} ${member.id} --delete`,
      );
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(
    error instanceof MemberDeletionRefused ? error.message
    : error instanceof Error ? (error.stack ?? error.message)
    : error,
  );
  process.exit(1);
});
