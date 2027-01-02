-- "Looking for help" (projects.md, slice 8): a help request can be opened for
-- one of its author's projects.
ALTER TABLE "help_requests" ADD COLUMN IF NOT EXISTS "project_id" uuid;
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "help_requests" ADD CONSTRAINT "help_requests_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
	WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "help_requests_project_created_idx" ON "help_requests" USING btree ("project_id","created_at") WHERE "project_id" is not null;
