import { sql, type SQL } from "drizzle-orm";
import type { SimilarHelpRequest } from "@allaboard/types";

import type { AppDatabase } from "../db/client.js";
import { ACCENTED, foldText, UNACCENTED } from "../services/chat-search.js";
import { authorProfileFor, loadAuthorProfiles } from "../services/user-profile.js";
import { feedPublicVisibility } from "./feed-query.js";
import { helpRequests, skills, subjects } from "../db/schema.js";

/**
 * Requests close to a title being typed (Docs/product/help-requests.md). It
 * only shows them: two problems that look alike may not have the same answer.
 */

export const SIMILAR_TITLE_MAX = 500;
/** More would take the place of the form. */
export const SIMILAR_LIMIT = 3;
const EXCERPT_LENGTH = 180;
/**
 * Measured on the demo requests: 25 titles written another way all find theirs
 * first, 21 when that request has no tag, and 23 unrelated ones find nothing
 * (some of them in similar-requests.test.ts).
 */
const ENOUGH_OF_THE_TITLE = 0.45;

/** Words that any question can hold: they count for nothing. Without accents, as `fold` leaves them. */
const GENERIC_WORDS =
  "probleme souci erreur bug aide aider besoin question demande comment pourquoi quand combien " +
  "marcher marche fonctionner fonctionne faire fait utiliser utilise essayer comprendre comprends " +
  "savoir sais trouver mettre voir passer bon bonne mauvais petit grand nouveau nouvelle simple " +
  "toujours jamais rien tout tous toute quelque chose quel quelle quelles meilleur difference entre " +
  "vraiment encore deja apres avant depuis sans code projet app application " +
  "help error issue problem how why when what does not work working use using make get getting " +
  "the with without cannot can best way between difference my";

/** Words of a tag, a skill or a subject, folded and stemmed as the title. */
const nameVector = (name: SQL) =>
  sql`to_tsvector('french', regexp_replace(translate(lower(${name}), ${ACCENTED}, ${UNACCENTED}), '[^[:alnum:]]+', ' ', 'g'))`;

/** As the generated column `help_requests.similar_vector` (drizzle/0062_similar_help_requests.sql). */
function fold(text: string): string {
  return foldText(text).replace(/[^\p{L}\p{N}]+/gu, " ");
}

type Found = {
  id: string;
  title: string;
  status: "open" | "resolved";
  responses_count: number;
  created_at: Date | string;
  helpful_author_id: string | null;
  helpful_body: string | null;
  helpful_has_code: boolean | null;
};

/** One line of the reply that helped: enough to know whether to open it. */
function excerpt(body: string): string {
  const text = body.replace(/```[\s\S]*?```/g, " ").replace(/\s+/g, " ").trim();
  return text.length <= EXCERPT_LENGTH ? text : `${text.slice(0, EXCERPT_LENGTH).trimEnd()}…`;
}

/**
 * Each word of the title counts once: 1 in a title, 0.6 as a tag, 0.4 in a
 * description. A request is close when it shares at least two words, for nearly
 * half of the title. Two and a half points are enough for a long one.
 *
 * One of them must name a subject: a skill, a school subject, a tag that any
 * request carries, or a word that the request has in its title and in its
 * description. Without it, two titles can share a sentence and not a problem
 * ("React shows a blank page", "WordPress shows a blank page").
 */
export async function findSimilarRequests(
  db: AppDatabase,
  title: string,
  limit = SIMILAR_LIMIT,
): Promise<SimilarHelpRequest[]> {
  const folded = fold(title.slice(0, SIMILAR_TITLE_MAX)).trim();
  if (!folded) return [];
  const { rows } = await db.execute<Found>(sql`
    WITH words AS (
      SELECT unnest(tsvector_to_array(to_tsvector('french', ${folded}))) AS word
      EXCEPT
      SELECT unnest(tsvector_to_array(to_tsvector('french', ${GENERIC_WORDS})))
    ), names AS MATERIALIZED (
      SELECT DISTINCT unnest(${helpRequests.tags}) AS name FROM ${helpRequests}
      UNION SELECT ${skills.label} FROM ${skills}
      UNION SELECT ${subjects.name} FROM ${subjects}
    ), typed AS MATERIALIZED (
      SELECT word, quote_literal(word)::tsquery AS query, EXISTS (
        SELECT 1 FROM names WHERE ${nameVector(sql`name`)} @@ quote_literal(word)::tsquery
      ) AS subject
      FROM words
    ), scored AS (
      SELECT ${helpRequests.id} AS id, sum(points) AS points
      FROM ${helpRequests}
      CROSS JOIN typed
      CROSS JOIN LATERAL (
        SELECT CASE
          WHEN "help_requests"."similar_vector" @@ (quote_literal(word) || ':A')::tsquery THEN 1
          WHEN EXISTS (
            SELECT 1 FROM unnest(${helpRequests.tags}) AS tag WHERE ${nameVector(sql`tag`)} @@ query
          ) THEN 0.6
          WHEN "help_requests"."similar_vector" @@ query THEN 0.4
        END AS points
      ) AS match
      WHERE ${feedPublicVisibility}
        AND "help_requests"."similar_vector" @@ (
          SELECT string_agg(quote_literal(word), ' | ')::tsquery FROM words
        )
        AND points IS NOT NULL
      GROUP BY ${helpRequests.id}
      HAVING count(*) >= 2
        AND bool_or(
          subject
          OR (
            "help_requests"."similar_vector" @@ (quote_literal(word) || ':A')::tsquery
            AND "help_requests"."similar_vector" @@ (quote_literal(word) || ':B')::tsquery
          )
        )
        AND sum(points) >= least((SELECT count(*) FROM words) * ${ENOUGH_OF_THE_TITLE}::numeric, 2.5)
    )
    SELECT
      r.id, r.title, r.status, r.responses_count, r.created_at,
      h.author_id AS helpful_author_id, h.body AS helpful_body,
      (h.code_snippet IS NOT NULL) AS helpful_has_code
    FROM scored
    JOIN help_requests r ON r.id = scored.id
    LEFT JOIN responses h
      ON h.id = r.helpful_response_id AND NOT h.flagged_for_moderation
    ORDER BY
      -- A solution first, then a solved problem, then the closest.
      (h.id IS NOT NULL) DESC, (r.status = 'resolved') DESC, scored.points DESC, r.created_at DESC
    LIMIT ${limit}
  `);
  const authors = await loadAuthorProfiles(
    db,
    rows.flatMap((row) => (row.helpful_author_id ? [row.helpful_author_id] : [])),
  );
  return rows.map((row) => {
    const helper = authorProfileFor(authors, row.helpful_author_id ?? "");
    return {
      id: row.id,
      title: row.title,
      status: row.status,
      responsesCount: row.responses_count,
      createdAt: new Date(row.created_at).toISOString(),
      ...(row.helpful_body !== null
        ? {
            helpful: {
              excerpt: excerpt(row.helpful_body),
              hasCode: Boolean(row.helpful_has_code) || row.helpful_body.includes("```"),
              ...(helper ? { authorName: helper.displayName } : {}),
            },
          }
        : {}),
    };
  });
}
