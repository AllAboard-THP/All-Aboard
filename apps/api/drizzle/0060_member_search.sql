-- Search for members (Docs/product/member-search.md, slice 1).
-- "searchable" is null for the accounts that were never asked: they do not
-- appear in the results until they answer.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "searchable" boolean;
--> statement-breakpoint
-- The words of the name: lowercase, without accents, once with hyphens and
-- apostrophes as spaces and once without them ("n diaye" and "ndiaye"). Reads
-- the name only, never the e-mail address. "simple", not "french": a name has no
-- plural and no word to skip. Keep the folding in sync with
-- apps/api/src/services/member-search.ts.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "name_search" tsvector
  GENERATED ALWAYS AS (to_tsvector('simple',
    regexp_replace(replace(replace(replace(translate(regexp_replace(normalize(lower(coalesce("full_name", '')), NFD), '[\u0300-\u036f]', '', 'g'), 'łøđı', 'lodi'), 'ß', 'ss'), 'œ', 'oe'), 'æ', 'ae'), '[^[:alnum:]]+', ' ', 'g')
    || ' ' ||
    regexp_replace(regexp_replace(replace(replace(replace(translate(regexp_replace(normalize(lower(coalesce("full_name", '')), NFD), '[\u0300-\u036f]', '', 'g'), 'łøđı', 'lodi'), 'ß', 'ss'), 'œ', 'oe'), 'æ', 'ae'), '[''’-]+', '', 'g'), '[^[:alnum:]]+', ' ', 'g')
  )) STORED;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "users_name_search_idx" ON "users" USING gin ("name_search");
