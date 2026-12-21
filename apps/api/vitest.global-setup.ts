import { isTestDatabaseUrl } from "./src/db/test-database.js";

/** Stop before any suite runs when DATABASE_URL points at a non-test database. */
export default function setup(): void {
  const url = process.env.DATABASE_URL?.trim();
  if (url && !isTestDatabaseUrl(url)) {
    throw new Error(
      "DATABASE_URL is not a *_test database: the API suites would fill it with test rows. " +
        "Run `pnpm test` from the repository root, or unset DATABASE_URL for unit tests only.",
    );
  }
}
