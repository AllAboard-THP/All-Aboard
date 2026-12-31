-- Search for members by skill (Docs/product/member-search.md, slice 2).
-- Until now the question and the sign-up form only spoke of the name. Whoever
-- agreed to that did not agree to be listed to strangers for a skill: the app
-- asks them again, with the new text. A "no" stays a "no".
UPDATE "users" SET "searchable" = NULL WHERE "searchable";
