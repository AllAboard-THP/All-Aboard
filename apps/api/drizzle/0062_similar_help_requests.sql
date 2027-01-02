-- Similar requests while someone types a title (Docs/product/help-requests.md).
-- French full text, accents folded like the chat (0032_chat_search.sql), and
-- punctuation as spaces: "React.memo" holds "react". Title in A, description
-- in B. Keep the folding in sync with apps/api/src/lib/similar-requests.ts.
ALTER TABLE "help_requests" ADD COLUMN IF NOT EXISTS "similar_vector" tsvector
  GENERATED ALWAYS AS (
    setweight(to_tsvector('french', regexp_replace(replace(replace(translate(lower(coalesce("title", '')), 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), 'œ', 'oe'), 'æ', 'ae'), '[^[:alnum:]]+', ' ', 'g')), 'A')
    || setweight(to_tsvector('french', regexp_replace(replace(replace(translate(lower(coalesce("body", '')), 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), 'œ', 'oe'), 'æ', 'ae'), '[^[:alnum:]]+', ' ', 'g')), 'B')
  ) STORED;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "help_requests_similar_idx" ON "help_requests" USING gin ("similar_vector");
