import { describe, expect, it } from "vitest";
import { isTestDatabaseUrl, resolveTestDatabaseUrl } from "./test-database.js";

const DEV = "postgresql://u:p@127.0.0.1:5432/allaboard";

describe("resolveTestDatabaseUrl", () => {
  it("suffixes the dev database name", () => {
    expect(resolveTestDatabaseUrl({ DATABASE_URL: DEV })).toBe(`${DEV}_test`);
    expect(resolveTestDatabaseUrl({ DATABASE_URL: `${DEV}?sslmode=disable` })).toBe(
      `${DEV}_test?sslmode=disable`,
    );
  });

  it("keeps a database that is already a test one (CI)", () => {
    expect(resolveTestDatabaseUrl({ DATABASE_URL: `${DEV}_test` })).toBe(`${DEV}_test`);
  });

  it("prefers TEST_DATABASE_URL, but only for a _test database", () => {
    const other = "postgresql://u:p@127.0.0.1:5432/other_test";
    expect(resolveTestDatabaseUrl({ DATABASE_URL: DEV, TEST_DATABASE_URL: other })).toBe(other);
    expect(() => resolveTestDatabaseUrl({ TEST_DATABASE_URL: DEV })).toThrow("_test");
  });

  it("rejects missing URLs and missing database names", () => {
    expect(() => resolveTestDatabaseUrl({})).toThrow("required");
    expect(() =>
      resolveTestDatabaseUrl({ DATABASE_URL: "postgresql://u:p@127.0.0.1:5432" }),
    ).toThrow("must name a database");
  });
});

describe("isTestDatabaseUrl", () => {
  it("looks at the database name only", () => {
    expect(isTestDatabaseUrl(DEV)).toBe(false);
    expect(isTestDatabaseUrl("postgresql://u_test:p@db_test:5432/allaboard")).toBe(false);
    expect(isTestDatabaseUrl(`${DEV}_test`)).toBe(true);
  });
});
