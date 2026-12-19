-- #241 lot 2: edit a text message, reply to a message, react with a fixed set of emoji.
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "edited_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "reply_to_message_id" uuid REFERENCES "messages"("id") ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "messages_reply_to_idx" ON "messages" ("reply_to_message_id") WHERE "reply_to_message_id" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "message_reactions" (
	"message_id" uuid NOT NULL REFERENCES "messages"("id") ON DELETE CASCADE,
	"user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
	"emoji" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "message_reactions_pkey" PRIMARY KEY ("message_id", "user_id", "emoji"),
	CONSTRAINT "message_reactions_emoji_check" CHECK ("emoji" IN ('👍', '❤️', '😂', '😮', '🙏', '✅'))
);
