-- Catch-up for 0026_projects. On dev, 0027 was applied before 0026 was merged:
-- Drizzle only runs migrations newer than the last applied one, so it skipped
-- 0026 and 0029_project_votes then failed on the missing "projects" table.
-- Same statements as 0026, all idempotent: a no-op where 0026 already ran.
CREATE TABLE IF NOT EXISTS "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"body_markdown" text,
	"github_repo_url" text,
	"readme_imported_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "projects_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "projects_owner_created_idx" ON "projects" USING btree ("owner_id","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "projects_created_idx" ON "projects" USING btree ("created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "project_skills" (
	"project_id" uuid NOT NULL,
	"skill_id" uuid NOT NULL,
	CONSTRAINT "project_skills_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "project_skills_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE no action ON UPDATE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "project_skills_project_skill_unique" ON "project_skills" USING btree ("project_id","skill_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_skills_skill_idx" ON "project_skills" USING btree ("skill_id");
