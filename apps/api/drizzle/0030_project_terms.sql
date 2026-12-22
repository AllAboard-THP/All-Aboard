-- Project terms on Intuition (ADR 0011 §2c): `(owner) contributedTo (project)`,
-- created by the operator at the first +1. Retry state as for resources.
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "claim_triple_id" text;
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "terms_tx_hash" text;
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "terms_published_at" timestamptz;
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "publish_attempts" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "publish_error" text;
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "next_publish_at" timestamptz;
