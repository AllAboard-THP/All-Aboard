-- When the member proved that the address of the account is theirs (ADR 0007).
-- An address typed at sign-up stays null. A linked Google account with the same
-- address is the only proof stored so far.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "email_verified_at" timestamptz;
--> statement-breakpoint
UPDATE "users" AS u
SET "email_verified_at" = o."created_at"
FROM "oauth_accounts" AS o
WHERE o."user_id" = u."id"
  AND o."provider" = 'google'
  AND lower(o."email") = u."email"
  AND u."email_verified_at" IS NULL;
