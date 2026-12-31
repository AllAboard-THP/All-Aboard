/**
 * #241: removes chat media objects that no message references, and the notes of
 * connection requests that expired without an answer (connections.md, slice 3).
 *
 *   pnpm --filter api media:gc --dry-run      # local, lists what it would delete
 *   node dist/scripts/media-gc.js [--dry-run] # in the API container
 *
 * Reads the same `MESSAGE_MEDIA_STORAGE` / `S3_*` variables as the API, and
 * needs `DATABASE_URL`: without the list of referenced keys every object
 * would look orphaned, so the script refuses to run.
 */
import { isNotNull } from "drizzle-orm";

import { createDb, createPool } from "../db/client.js";
import { messages } from "../db/schema.js";
import { eraseExpiredNotes } from "../lib/connections.js";
import {
  getMediaStorage,
  getMessageMediaStorageDir,
  getMessageMediaStorageMode,
  readS3MediaConfig,
} from "../lib/media-storage/index.js";
import {
  collectMediaGarbage,
  listLocalMediaObjects,
  listS3MediaObjects,
} from "../lib/media-storage/gc.js";
import { createS3Client } from "../lib/media-storage/s3-provider.js";
import { loadOpenReportMediaKeys } from "../services/chat-safety.js";

async function readDatabase(dryRun: boolean): Promise<{ keys: Set<string>; notes: number }> {
  const pool = createPool();
  if (!pool) {
    throw new Error(
      "DATABASE_URL is unset. media:gc needs the database to know which objects are still used.",
    );
  }
  try {
    const db = createDb(pool);
    const rows = await db
      .select({ key: messages.attachmentKey })
      .from(messages)
      .where(isNotNull(messages.attachmentKey));
    const keys = new Set(rows.map((r) => r.key!).filter(Boolean));
    // #241: media of a reported message stays while the report is open.
    for (const key of await loadOpenReportMediaKeys(db)) keys.add(key);
    return { keys, notes: await eraseExpiredNotes(db, { dryRun }) };
  } finally {
    await pool.end();
  }
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes("--dry-run");
  const mode = getMessageMediaStorageMode();
  const { keys: referencedKeys, notes } = await readDatabase(dryRun);

  let objects;
  let where: string;
  if (mode === "s3") {
    const config = readS3MediaConfig();
    objects = listS3MediaObjects(createS3Client(config), config);
    where = `s3 bucket ${config.bucket}`;
  } else {
    const dir = getMessageMediaStorageDir();
    objects = listLocalMediaObjects(dir);
    where = `local dir ${dir}`;
  }

  const storage = getMediaStorage();
  const result = await collectMediaGarbage({
    objects,
    referencedKeys,
    remove: (key) => storage.delete(key),
    dryRun,
  });

  console.log(
    JSON.stringify(
      {
        where,
        ...result,
        // Keep the output short on large buckets.
        orphans: result.orphans.slice(0, 50),
        orphanCount: result.orphans.length,
        expiredConnectionNotes: notes,
      },
      null,
      2,
    ),
  );
  if (result.failed.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
