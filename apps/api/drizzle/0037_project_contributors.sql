-- Co-contributors (projects.md, slice 9): the owner invites, the member accepts.
-- One row per project and member, reused by a later invitation.
DO $$ BEGIN
	CREATE TYPE "public"."project_contributor_status" AS ENUM('pending', 'accepted', 'declined', 'cancelled', 'left', 'removed');
EXCEPTION
	WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "project_contributors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"status" "project_contributor_status" DEFAULT 'pending' NOT NULL,
	"invited_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status_changed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_contributors_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "project_contributors_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "project_contributors_project_user_unique" ON "project_contributors" USING btree ("project_id","user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_contributors_project_status_idx" ON "project_contributors" USING btree ("project_id","status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_contributors_user_status_idx" ON "project_contributors" USING btree ("user_id","status");
