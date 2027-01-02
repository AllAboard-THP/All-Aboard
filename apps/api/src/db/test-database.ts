import pg from "pg";

const TEST_SUFFIX = "_test";

function databaseName(url: string): string {
  return decodeURIComponent(new URL(url).pathname.slice(1));
}

/** The DB suites leave rows behind, so they may only touch a `*_test` database. */
export function isTestDatabaseUrl(url: string): boolean {
  return databaseName(url).endsWith(TEST_SUFFIX);
}

/**
 * URL of the database the test suites use: `TEST_DATABASE_URL` when set,
 * otherwise `DATABASE_URL` with its database name suffixed `_test`. A name that
 * already ends with `_test` (CI) is kept as is.
 */
export function resolveTestDatabaseUrl(env: {
  DATABASE_URL?: string;
  TEST_DATABASE_URL?: string;
}): string {
  const explicit = env.TEST_DATABASE_URL?.trim();
  if (explicit) {
    if (!isTestDatabaseUrl(explicit)) {
      throw new Error(`TEST_DATABASE_URL must name a database ending with "${TEST_SUFFIX}"`);
    }
    return explicit;
  }

  const base = env.DATABASE_URL?.trim();
  if (!base) throw new Error("DATABASE_URL or TEST_DATABASE_URL is required");
  if (!databaseName(base)) throw new Error("DATABASE_URL must name a database");
  if (isTestDatabaseUrl(base)) return base;

  const url = new URL(base);
  url.pathname += TEST_SUFFIX;
  return url.toString();
}

function hasCode(error: unknown, ...codes: string[]): boolean {
  return error instanceof Error && "code" in error && codes.includes(String(error.code));
}

/** Create the database if it does not exist, through the server's `postgres` database. */
export async function ensureDatabase(url: string): Promise<void> {
  const probe = new pg.Client({ connectionString: url });
  try {
    await probe.connect();
    return;
  } catch (error) {
    // 3D000: the database does not exist. Anything else is a real failure.
    if (!hasCode(error, "3D000")) throw error;
  } finally {
    await probe.end().catch(() => undefined);
  }

  const adminUrl = new URL(url);
  adminUrl.pathname = "/postgres";
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE ${pg.escapeIdentifier(databaseName(url))}`);
  } catch (error) {
    // Another run (e.g. a second worktree) created it in the meantime.
    if (!hasCode(error, "42P04", "23505")) throw error;
  } finally {
    await admin.end();
  }
}
