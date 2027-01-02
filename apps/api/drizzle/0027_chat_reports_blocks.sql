-- #241: reports on chat messages or people, handled by admins, and blocks between users.
DO $$ BEGIN
  CREATE TYPE "chat_report_reason" AS ENUM ('spam', 'harassment', 'inappropriate', 'other');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "chat_report_status" AS ENUM ('open', 'resolved', 'dismissed');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "chat_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reporter_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
	"reported_user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
	"conversation_id" uuid NOT NULL REFERENCES "conversations"("id") ON DELETE CASCADE,
	"message_id" uuid REFERENCES "messages"("id") ON DELETE SET NULL,
	"snapshot_kind" "message_kind",
	"snapshot_body" text,
	"snapshot_attachment_key" text,
	"snapshot_attachment_mime" text,
	"snapshot_created_at" timestamp with time zone,
	"reason" "chat_report_reason" NOT NULL,
	"details" text,
	"status" "chat_report_status" DEFAULT 'open' NOT NULL,
	"handled_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
	"handled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_reports_not_self" CHECK ("reporter_id" <> "reported_user_id"),
	CONSTRAINT "chat_reports_details_length" CHECK ("details" IS NULL OR char_length("details") <= 1000)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "chat_reports_status_created_idx" ON "chat_reports" ("status", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "chat_reports_snapshot_key_idx" ON "chat_reports" ("snapshot_attachment_key") WHERE "snapshot_attachment_key" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_blocks" (
	"blocker_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
	"blocked_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_blocks_pkey" PRIMARY KEY ("blocker_id", "blocked_id"),
	CONSTRAINT "user_blocks_not_self" CHECK ("blocker_id" <> "blocked_id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_blocks_blocked_idx" ON "user_blocks" ("blocked_id");
