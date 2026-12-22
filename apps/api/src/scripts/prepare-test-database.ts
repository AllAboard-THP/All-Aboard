/**
 * Create the test database if needed and print its URL on stdout.
 * Used by `scripts/test-with-db.sh`; see `db/test-database.ts` for the rules.
 */
import { ensureDatabase, resolveTestDatabaseUrl } from "../db/test-database.js";

try {
  const url = resolveTestDatabaseUrl(process.env);
  await ensureDatabase(url);
  console.log(url);
} catch (error) {
  console.error("prepare-test-database: failed", error);
  process.exitCode = 1;
}
