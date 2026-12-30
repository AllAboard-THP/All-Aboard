-- Missions slice 7 (Docs/product/missions.md): when a mission was completed or
-- cancelled, and when an accepted participant left. Both stay empty on existing
-- rows, so that nothing old lights up.
ALTER TABLE "missions" ADD COLUMN IF NOT EXISTS "closed_at" timestamptz;
--> statement-breakpoint
ALTER TABLE "mission_applications" ADD COLUMN IF NOT EXISTS "left_at" timestamptz;
