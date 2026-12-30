-- Who sees a member's crew (Docs/product/connections.md, slice 4). A link shows
-- to someone else only when both ends chose to show theirs.
DO $$ BEGIN
  CREATE TYPE "connections_visibility" AS ENUM ('only_me', 'connections');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "connections_visibility" "connections_visibility" DEFAULT 'only_me' NOT NULL;
