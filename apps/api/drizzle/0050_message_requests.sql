-- Message requests (Docs/product/connections.md, slice 1): a first message from
-- someone the recipient has not dealt with waits in their "Requests" tab.
-- One state per participant. Existing conversations stay in both inboxes.
DO $$ BEGIN
  CREATE TYPE "conversation_request_state" AS ENUM ('accepted', 'pending', 'ignored');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
ALTER TABLE "conversation_participants"
  ADD COLUMN IF NOT EXISTS "request_state" "conversation_request_state" DEFAULT 'accepted' NOT NULL;
--> statement-breakpoint
-- When the request arrived. Null: no message was ever sent as a request.
ALTER TABLE "conversation_participants"
  ADD COLUMN IF NOT EXISTS "requested_at" timestamp with time zone;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "conversation_participants_pending_idx"
  ON "conversation_participants" ("user_id") WHERE "request_state" = 'pending';
--> statement-breakpoint
-- `notify_on_message` now turns chat pushes on or off. Until today it was the
-- "Private messages" box of e-mails that were never sent, and nothing read it:
-- start again from "yes", so that nobody who turned the bell on loses pushes.
UPDATE "users" SET "notify_on_message" = true WHERE NOT "notify_on_message";
