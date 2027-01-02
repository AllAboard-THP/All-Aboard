-- #241 lot 3: images and PDF in the chat. New kinds `image` and `file`, source
-- `upload`, and the original file name. Added values are not used in this
-- migration (Postgres forbids using a new enum value in the same transaction),
-- so the check below compares with 'text' only.
ALTER TYPE "message_kind" ADD VALUE IF NOT EXISTS 'image';
--> statement-breakpoint
ALTER TYPE "message_kind" ADD VALUE IF NOT EXISTS 'file';
--> statement-breakpoint
ALTER TYPE "attachment_source" ADD VALUE IF NOT EXISTS 'upload';
--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "attachment_name" text;
--> statement-breakpoint
ALTER TABLE "messages" DROP CONSTRAINT IF EXISTS "messages_kind_body_attachment_check";
--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_kind_body_attachment_check" CHECK (
  "deleted_at" IS NOT NULL
  OR ("message_kind" = 'text' AND "body" IS NOT NULL)
  OR ("message_kind" <> 'text' AND "attachment_key" IS NOT NULL)
);
