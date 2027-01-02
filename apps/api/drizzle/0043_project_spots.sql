-- Open spots, applications and confirmed contributions (projects.md, slice 16).
DO $$ BEGIN
  CREATE TYPE "project_spot_status" AS ENUM ('open', 'filled', 'closed');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "project_application_status" AS ENUM ('pending', 'accepted', 'declined', 'withdrawn', 'closed');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "project_spots" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "project_id" uuid NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "description" text NOT NULL,
  "status" "project_spot_status" DEFAULT 'open' NOT NULL,
  "opened_at" timestamptz DEFAULT now() NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_spots_project_status_idx" ON "project_spots" ("project_id", "status");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "project_spot_skills" (
  "spot_id" uuid NOT NULL REFERENCES "project_spots"("id") ON DELETE CASCADE,
  "skill_id" uuid NOT NULL REFERENCES "skills"("id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "project_spot_skills_spot_skill_unique" ON "project_spot_skills" ("spot_id", "skill_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_spot_skills_skill_idx" ON "project_spot_skills" ("skill_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "project_applications" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "spot_id" uuid NOT NULL REFERENCES "project_spots"("id") ON DELETE CASCADE,
  "applicant_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "message" text,
  "status" "project_application_status" DEFAULT 'pending' NOT NULL,
  "applied_at" timestamptz DEFAULT now() NOT NULL,
  "answered_at" timestamptz,
  "seen_at" timestamptz
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "project_applications_spot_applicant_unique" ON "project_applications" ("spot_id", "applicant_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_applications_applicant_status_idx" ON "project_applications" ("applicant_id", "status");
--> statement-breakpoint
-- Everyone who was ever on a team was invited: confirmed. Only when the column is
-- new, so that running this again never confirms someone who just joined.
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'project_contributors' AND column_name = 'confirmed_at'
  ) THEN
    ALTER TABLE "project_contributors" ADD COLUMN "confirmed_at" timestamptz;
    UPDATE "project_contributors"
      SET "confirmed_at" = coalesce("status_changed_at", now())
      WHERE "status" IN ('accepted', 'left', 'removed');
  END IF;
END $$;
