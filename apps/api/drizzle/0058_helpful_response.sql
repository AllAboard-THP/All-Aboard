-- The reply that the author of a help request says helped (help-requests.md).
-- Deleting the reply takes the mark off; the request stays resolved.
ALTER TABLE "help_requests" ADD COLUMN IF NOT EXISTS "helpful_response_id" uuid REFERENCES "responses"("id") ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "help_requests_helpful_response_idx" ON "help_requests" ("helpful_response_id") WHERE "helpful_response_id" IS NOT NULL;
