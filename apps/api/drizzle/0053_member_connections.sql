-- Connections between members (Docs/product/connections.md, slice 3): one row
-- per pair, reused. The requester and the recipient swap when the other asks.
DO $$ BEGIN
  CREATE TYPE "member_connection_status" AS ENUM ('pending', 'ignored', 'accepted', 'cancelled', 'removed');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "member_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pair_key" text NOT NULL,
	"requester_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
	"recipient_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
	"status" "member_connection_status" DEFAULT 'pending' NOT NULL,
	"note" text,
	"unanswered_count" integer DEFAULT 1 NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"responded_at" timestamp with time zone,
	"requester_seen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_connections_not_self" CHECK ("requester_id" <> "recipient_id"),
	CONSTRAINT "member_connections_note_length" CHECK ("note" IS NULL OR char_length("note") <= 200)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "member_connections_pair_unique" ON "member_connections" ("pair_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "member_connections_recipient_idx" ON "member_connections" ("recipient_id", "status", "requested_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "member_connections_requester_idx" ON "member_connections" ("requester_id", "status", "requested_at");
--> statement-breakpoint
-- A connection request can be reported too: it has no conversation.
DO $$ BEGIN
  CREATE TYPE "chat_report_source" AS ENUM ('message', 'connection_request');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
ALTER TABLE "chat_reports"
  ADD COLUMN IF NOT EXISTS "source" "chat_report_source" DEFAULT 'message' NOT NULL;
--> statement-breakpoint
ALTER TABLE "chat_reports" ALTER COLUMN "conversation_id" DROP NOT NULL;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "chat_reports" ADD CONSTRAINT "chat_reports_conversation_required"
    CHECK ("source" <> 'message' OR "conversation_id" IS NOT NULL);
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
