-- Performance audit: indexes on hot read paths that had none.
-- Responses of a help request, in display order (request detail, mentor feed).
CREATE INDEX IF NOT EXISTS "responses_help_request_created_idx" ON "responses" ("help_request_id", "created_at");
--> statement-breakpoint
-- Responses written by a user (public profile activity).
CREATE INDEX IF NOT EXISTS "responses_author_created_idx" ON "responses" ("author_id", "created_at");
--> statement-breakpoint
-- Feed and "unanswered" widget: newest help requests first.
CREATE INDEX IF NOT EXISTS "help_requests_created_at_idx" ON "help_requests" ("created_at");
