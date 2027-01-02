-- Missions slice 9 (Docs/product/missions.md): where the work happens, how much
-- time it takes, and until when people can apply. Empty on existing missions.
DO $$ BEGIN
  CREATE TYPE "mission_work_mode" AS ENUM ('remote', 'on_site', 'hybrid');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
ALTER TABLE "missions"
  ADD COLUMN IF NOT EXISTS "work_mode" "mission_work_mode",
  ADD COLUMN IF NOT EXISTS "city" text,
  ADD COLUMN IF NOT EXISTS "workload" text,
  ADD COLUMN IF NOT EXISTS "apply_by" timestamptz;
