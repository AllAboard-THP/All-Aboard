-- #241: a deleted message keeps its place as "Message deleted".
-- Its text and attachment columns are cleared, its media object removed.
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "messages" DROP CONSTRAINT IF EXISTS "messages_kind_body_attachment_check";
--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_kind_body_attachment_check" CHECK (
  "deleted_at" IS NOT NULL
  OR ("message_kind" = 'text' AND "body" IS NOT NULL)
  OR ("message_kind" IN ('audio', 'video') AND "attachment_key" IS NOT NULL)
);
