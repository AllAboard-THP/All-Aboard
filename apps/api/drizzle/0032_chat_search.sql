-- #241 lot 3: search across the viewer's conversations (French full text).
-- Accent folding uses translate() on lowercased text, then replace() for the
-- ligatures œ and æ: all immutable, so it fits a generated column, and needs
-- no extension (unaccent is not available everywhere). The API folds the query the same way. Keep the two character
-- lists in sync with apps/api/src/services/chat-search.ts.
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "search_vector" tsvector
  GENERATED ALWAYS AS (to_tsvector('french', replace(replace(translate(lower(coalesce("body", '')), 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), 'œ', 'oe'), 'æ', 'ae'))) STORED;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "messages_search_idx" ON "messages" USING gin ("search_vector");
--> statement-breakpoint
ALTER TABLE "message_annotations" ADD COLUMN IF NOT EXISTS "search_vector" tsvector
  GENERATED ALWAYS AS (to_tsvector('french', replace(replace(translate(lower(coalesce("body", '')), 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), 'œ', 'oe'), 'æ', 'ae'))) STORED;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "message_annotations_search_idx" ON "message_annotations" USING gin ("search_vector");
--> statement-breakpoint
ALTER TABLE "message_annotation_replies" ADD COLUMN IF NOT EXISTS "search_vector" tsvector
  GENERATED ALWAYS AS (to_tsvector('french', replace(replace(translate(lower(coalesce("body", '')), 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), 'œ', 'oe'), 'æ', 'ae'))) STORED;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "message_annotation_replies_search_idx" ON "message_annotation_replies" USING gin ("search_vector");
