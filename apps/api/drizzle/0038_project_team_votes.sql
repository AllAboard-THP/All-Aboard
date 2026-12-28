-- A +1 supports the whole team (projects.md, slice 10).
-- Skills a co-contributor worked with on the project.
CREATE TABLE IF NOT EXISTS "project_contributor_skills" (
	"contributor_id" uuid NOT NULL,
	"skill_id" uuid NOT NULL,
	CONSTRAINT "project_contributor_skills_contributor_id_project_contributors_id_fk" FOREIGN KEY ("contributor_id") REFERENCES "public"."project_contributors"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "project_contributor_skills_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE no action ON UPDATE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "project_contributor_skills_contributor_skill_unique" ON "project_contributor_skills" USING btree ("contributor_id","skill_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_contributor_skills_skill_idx" ON "project_contributor_skills" USING btree ("skill_id");
--> statement-breakpoint
-- Co-contributors a +1 includes. Rows are kept and reopened, never recreated:
-- their id is the source of a deposit in slice 11.
CREATE TABLE IF NOT EXISTS "project_vote_contributors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vote_id" uuid NOT NULL,
	"contributor_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "project_vote_contributors_vote_id_project_votes_id_fk" FOREIGN KEY ("vote_id") REFERENCES "public"."project_votes"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "project_vote_contributors_contributor_id_project_contributors_id_fk" FOREIGN KEY ("contributor_id") REFERENCES "public"."project_contributors"("id") ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "project_vote_contributors_vote_contributor_unique" ON "project_vote_contributors" USING btree ("vote_id","contributor_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_vote_contributors_contributor_idx" ON "project_vote_contributors" USING btree ("contributor_id");
