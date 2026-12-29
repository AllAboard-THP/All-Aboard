-- Rows written before 15 June 2026 name their author by email or short name
-- (`bob`) instead of the account id. The API now compares account ids only, so
-- give these rows to their account, once.
--
-- An address proves the author only if the account existed when the row was
-- written: a later sign-up may use any address. `bob` and `alice` are the seeded
-- accounts, created after their first requests. Every other short name was typed
-- freely at login: it stays as it is, and nobody but an admin can act on the row.
CREATE TEMP TABLE "old_author_keys" AS
  SELECT "email" AS "key", "id"::text AS "account_id",
    CASE WHEN "email" IN ('bob@dev.local', 'alice@dev.local')
      THEN '-infinity'::timestamptz ELSE "created_at" END AS "since"
  FROM "users"
  UNION ALL
  SELECT split_part("email", '@', 1), "id"::text, '-infinity'::timestamptz
  FROM "users"
  WHERE "email" IN ('bob@dev.local', 'alice@dev.local');
--> statement-breakpoint
UPDATE "help_requests" AS r
SET "author_id" = k."account_id"
FROM "old_author_keys" AS k
WHERE k."key" = lower(trim(r."author_id")) AND k."since" <= r."created_at";
--> statement-breakpoint
UPDATE "responses" AS r
SET "author_id" = k."account_id"
FROM "old_author_keys" AS k
WHERE k."key" = lower(trim(r."author_id")) AND k."since" <= r."created_at";
--> statement-breakpoint
-- A member could like a request again after the switch to account ids: keep their
-- first like, and take the others off the counter.
WITH "owned" AS (
  SELECT l."id", row_number() OVER (
    PARTITION BY coalesce(k."account_id", l."user_id"), l."help_request_id"
    ORDER BY l."created_at", l."id"
  ) AS "rank"
  FROM "likes" AS l
  LEFT JOIN "old_author_keys" AS k
    ON k."key" = lower(trim(l."user_id")) AND k."since" <= l."created_at"
), "removed" AS (
  DELETE FROM "likes" WHERE "id" IN (SELECT "id" FROM "owned" WHERE "rank" > 1)
  RETURNING "help_request_id"
)
UPDATE "help_requests" AS r
SET "likes_count" = greatest(0, r."likes_count" - d."total")
FROM (SELECT "help_request_id", count(*)::int AS "total" FROM "removed" GROUP BY 1) AS d
WHERE d."help_request_id" = r."id";
--> statement-breakpoint
UPDATE "likes" AS l
SET "user_id" = k."account_id"
FROM "old_author_keys" AS k
WHERE k."key" = lower(trim(l."user_id")) AND k."since" <= l."created_at";
--> statement-breakpoint
WITH "owned" AS (
  SELECT b."id", row_number() OVER (
    PARTITION BY coalesce(k."account_id", b."user_id"), b."help_request_id"
    ORDER BY b."created_at", b."id"
  ) AS "rank"
  FROM "bookmarks" AS b
  LEFT JOIN "old_author_keys" AS k
    ON k."key" = lower(trim(b."user_id")) AND k."since" <= b."created_at"
), "removed" AS (
  DELETE FROM "bookmarks" WHERE "id" IN (SELECT "id" FROM "owned" WHERE "rank" > 1)
  RETURNING "help_request_id"
)
UPDATE "help_requests" AS r
SET "bookmarks_count" = greatest(0, r."bookmarks_count" - d."total")
FROM (SELECT "help_request_id", count(*)::int AS "total" FROM "removed" GROUP BY 1) AS d
WHERE d."help_request_id" = r."id";
--> statement-breakpoint
UPDATE "bookmarks" AS b
SET "user_id" = k."account_id"
FROM "old_author_keys" AS k
WHERE k."key" = lower(trim(b."user_id")) AND k."since" <= b."created_at";
--> statement-breakpoint
DROP TABLE "old_author_keys";
