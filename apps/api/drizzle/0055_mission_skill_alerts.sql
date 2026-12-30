-- Missions slice 8 (Docs/product/missions.md): members who want to hear about new
-- missions, skill by skill, and when each one last opened the list.
CREATE TABLE IF NOT EXISTS "mission_skill_alerts" (
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "skill_id" uuid NOT NULL REFERENCES "skills"("id") ON DELETE CASCADE,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  PRIMARY KEY ("user_id", "skill_id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mission_skill_alerts_skill_idx" ON "mission_skill_alerts" ("skill_id");
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "mission_alerts_seen_at" timestamptz;
