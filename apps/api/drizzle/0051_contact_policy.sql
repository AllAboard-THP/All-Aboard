-- Who can contact a member first (Docs/product/connections.md, slice 2).
-- People the member has dealt with always can, whatever the value.
DO $$ BEGIN
  CREATE TYPE "contact_policy" AS ENUM ('everyone', 'shared_context', 'nobody');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "contact_policy" "contact_policy" DEFAULT 'everyone' NOT NULL;
