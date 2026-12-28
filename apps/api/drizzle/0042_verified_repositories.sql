-- Verified GitHub repository (projects.md, slice 14).
-- Not in "oauth_accounts": those rows are ways to sign in, this one is not.
CREATE TABLE IF NOT EXISTS "github_accounts" (
  "user_id" uuid PRIMARY KEY NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "github_id" bigint NOT NULL UNIQUE,
  "login" text NOT NULL,
  "show_on_profile" boolean DEFAULT false NOT NULL,
  "linked_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "project_repositories" (
  "project_id" uuid PRIMARY KEY NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "github_repo_id" bigint,
  "full_name" text,
  "fork_of" text,
  "language" text,
  "license" text,
  "pushed_at" timestamptz,
  "archived" boolean DEFAULT false NOT NULL,
  "failures" integer DEFAULT 0 NOT NULL,
  "checked_at" timestamptz,
  "next_check_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_repositories_next_check_idx" ON "project_repositories" ("next_check_at");
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "repo_proof_kind" AS ENUM ('owner', 'contributor');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "project_repo_proofs" (
  "project_id" uuid NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "kind" "repo_proof_kind",
  "commit_count" integer,
  "verified_at" timestamptz,
  "failures" integer DEFAULT 0 NOT NULL,
  "failure_reason" text,
  "checked_at" timestamptz DEFAULT now() NOT NULL,
  PRIMARY KEY ("project_id", "user_id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_repo_proofs_user_idx" ON "project_repo_proofs" ("user_id");
