-- Resource terms on Intuition (ADR 0011 §2b, #216): `(resource) hasTag (useful)`
-- that members vote on, and `(resource) authoredBy (author)`, created by the
-- operator. Retry state as for certifications (ADR 0009 §5).
ALTER TABLE "resources" ADD COLUMN IF NOT EXISTS "claim_triple_id" text;
--> statement-breakpoint
ALTER TABLE "resources" ADD COLUMN IF NOT EXISTS "authorship_triple_id" text;
--> statement-breakpoint
ALTER TABLE "resources" ADD COLUMN IF NOT EXISTS "terms_tx_hash" text;
--> statement-breakpoint
ALTER TABLE "resources" ADD COLUMN IF NOT EXISTS "terms_published_at" timestamptz;
--> statement-breakpoint
ALTER TABLE "resources" ADD COLUMN IF NOT EXISTS "publish_attempts" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "resources" ADD COLUMN IF NOT EXISTS "publish_error" text;
--> statement-breakpoint
ALTER TABLE "resources" ADD COLUMN IF NOT EXISTS "next_publish_at" timestamptz;
