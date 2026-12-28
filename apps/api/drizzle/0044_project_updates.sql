-- Updates written by the team of a project (projects.md, slice 19).
CREATE TABLE IF NOT EXISTS "project_updates" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "project_id" uuid NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "author_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "body" text,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "edited_at" timestamptz,
  "deleted_at" timestamptz
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_updates_project_created_idx" ON "project_updates" ("project_id", "created_at") WHERE "deleted_at" IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_updates_author_created_idx" ON "project_updates" ("author_id", "created_at");
--> statement-breakpoint
-- What a report keeps: the team can delete an update before an admin looks.
ALTER TABLE "project_reports" ADD COLUMN IF NOT EXISTS "snapshot_updates" jsonb;
