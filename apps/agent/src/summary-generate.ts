import { z } from "zod";

export const summaryGenerateBodySchema = z.object({
  title: z.string().min(1).max(500),
  body: z.string().max(50_000).optional(),
  codeSnippet: z.string().max(50_000).optional(),
  responses: z
    .array(
      z.object({
        authorName: z.string().max(200),
        body: z.string().max(10_000),
        helpful: z.boolean().optional(),
      }),
    )
    .max(100)
    .optional(),
});

/**
 * Without a model: the problem, then the reply that the author says helped.
 * Otherwise the last one, which may not be the solution.
 */
export function generateSummaryFallback(input: {
  title: string;
  body?: string;
  codeSnippet?: string;
  responses?: Array<{ authorName: string; body: string; helpful?: boolean }>;
}): string {
  // The sentence gets its own full stop.
  const problem = [input.title, input.body?.trim()]
    .filter(Boolean)
    .join(" — ")
    .replace(/[\s.]+$/, "");
  const helpful = input.responses?.find((response) => response.helpful);
  const quoted = helpful ?? input.responses?.at(-1);
  const text = quoted
    ? `${quoted.authorName} : ${quoted.body.trim().slice(0, 300)}`
    : "aucune.";
  const codeNote = input.codeSnippet?.trim()
    ? " Un extrait de code accompagnait la demande."
    : "";
  return `Problème : ${problem}.${codeNote} ${helpful ? "Solution" : "Dernière réponse"} : ${text}`;
}
