-- Missions slice 2: an admin can hide a mission (Docs/product/missions.md).
ALTER TABLE "missions" ADD COLUMN IF NOT EXISTS "hidden_at" timestamptz;
--> statement-breakpoint
ALTER TABLE "missions" ADD COLUMN IF NOT EXISTS "hidden_by" uuid REFERENCES "users"("id") ON DELETE SET NULL;
