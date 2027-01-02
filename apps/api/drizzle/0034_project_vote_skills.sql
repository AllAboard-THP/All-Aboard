-- +1 by skill (projects.md, slice 7): the skills a voter vouches for with their
-- project +1. Postgres only; the on-chain deposit is unchanged.
CREATE TABLE IF NOT EXISTS "project_vote_skills" (
	"vote_id" uuid NOT NULL,
	"skill_id" uuid NOT NULL,
	CONSTRAINT "project_vote_skills_vote_id_project_votes_id_fk" FOREIGN KEY ("vote_id") REFERENCES "public"."project_votes"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "project_vote_skills_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE no action ON UPDATE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "project_vote_skills_vote_skill_unique" ON "project_vote_skills" USING btree ("vote_id","skill_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_vote_skills_skill_idx" ON "project_vote_skills" USING btree ("skill_id");
