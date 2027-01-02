-- Missions slice 11 (Docs/product/missions.md): an author invites people who already
-- took part in one of their missions. One row per mission and person, reused.
DO $$ BEGIN
  CREATE TYPE "mission_invitation_status" AS ENUM ('pending', 'accepted', 'declined', 'cancelled');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "mission_invitations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "mission_id" uuid NOT NULL REFERENCES "missions"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "status" "mission_invitation_status" DEFAULT 'pending' NOT NULL,
  "invited_at" timestamptz DEFAULT now() NOT NULL,
  "answered_at" timestamptz
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "mission_invitations_mission_user_unique" ON "mission_invitations" ("mission_id", "user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mission_invitations_user_status_idx" ON "mission_invitations" ("user_id", "status");
--> statement-breakpoint
ALTER TABLE "mission_applications" ADD COLUMN IF NOT EXISTS "joined_by_invitation" boolean DEFAULT false NOT NULL;
