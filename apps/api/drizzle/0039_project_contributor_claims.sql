-- One claim per co-contributor on Intuition (projects.md, slice 11):
-- `(co-contributor) contributedTo (project)`, created by the operator at the
-- first +1 that includes them. Retry state as on `projects`.
-- `terms_requested_at` holds one of the project's 10 claims.
ALTER TABLE "project_contributors" ADD COLUMN IF NOT EXISTS "terms_requested_at" timestamptz;
--> statement-breakpoint
ALTER TABLE "project_contributors" ADD COLUMN IF NOT EXISTS "claim_triple_id" text;
--> statement-breakpoint
ALTER TABLE "project_contributors" ADD COLUMN IF NOT EXISTS "terms_tx_hash" text;
--> statement-breakpoint
ALTER TABLE "project_contributors" ADD COLUMN IF NOT EXISTS "terms_published_at" timestamptz;
--> statement-breakpoint
ALTER TABLE "project_contributors" ADD COLUMN IF NOT EXISTS "publish_attempts" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "project_contributors" ADD COLUMN IF NOT EXISTS "publish_error" text;
--> statement-breakpoint
ALTER TABLE "project_contributors" ADD COLUMN IF NOT EXISTS "next_publish_at" timestamptz;
