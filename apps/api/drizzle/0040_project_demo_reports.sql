-- Demo link and project reports (projects.md, slice 12).
-- `chat_report_status` (open, resolved, dismissed) is shared with the chat reports.
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "demo_url" text;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "project_report_reason" AS ENUM ('inappropriate', 'spam', 'not_theirs', 'other');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "project_reports" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "project_id" uuid NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "reporter_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "reason" "project_report_reason" NOT NULL,
  "details" text,
  "snapshot_title" text NOT NULL,
  "snapshot_summary" text NOT NULL,
  "snapshot_demo_url" text,
  "status" "chat_report_status" DEFAULT 'open' NOT NULL,
  "handled_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "handled_at" timestamptz,
  "created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "project_reports_one_open_idx" ON "project_reports" ("project_id", "reporter_id") WHERE "status" = 'open';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_reports_status_created_idx" ON "project_reports" ("status", "created_at");
