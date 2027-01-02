-- +1 on projects (Docs/product/projects.md, slice 3). Postgres only: one row
-- per voter and project, `revoked_at` on withdrawal. The on-chain deposit
-- comes with slice 4, from the `project_vote.changed` outbox events.
CREATE TABLE IF NOT EXISTS "project_votes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"voter_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "project_votes_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "project_votes_voter_id_users_id_fk" FOREIGN KEY ("voter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "project_votes_project_voter_unique" ON "project_votes" USING btree ("project_id","voter_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_votes_project_revoked_idx" ON "project_votes" USING btree ("project_id","revoked_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_votes_voter_updated_idx" ON "project_votes" USING btree ("voter_id","updated_at");
