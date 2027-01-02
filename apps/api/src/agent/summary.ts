import type { AgentSummaryGenerateBody, AgentSummaryGenerateResponse } from "@allaboard/types";
import { resolveAgentBaseUrl } from "./routing.js";

const DEFAULT_AGENT_TIMEOUT_MS = 10_000;

function stubSummary(body: AgentSummaryGenerateBody): AgentSummaryGenerateResponse {
  // The sentence gets its own full stop.
  const problem = [body.title, body.body?.trim()]
    .filter(Boolean)
    .join(" — ")
    .replace(/[\s.]+$/, "");
  const helpful = body.responses?.find((response) => response.helpful);
  const quoted = helpful ?? body.responses?.at(-1);
  const text = quoted
    ? `${quoted.authorName} : ${quoted.body.trim().slice(0, 300)}`
    : "aucune.";
  return {
    summary: `Problème : ${problem}. ${helpful ? "Solution" : "Dernière réponse"} : ${text}`,
  };
}

export type GenerateSummaryFn = (
  body: AgentSummaryGenerateBody,
) => Promise<AgentSummaryGenerateResponse>;

export function createSummaryGenerator(options?: {
  agentUrl?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}): GenerateSummaryFn {
  const agentUrl = options?.agentUrl ?? resolveAgentBaseUrl();
  const timeoutMs = options?.timeoutMs ?? DEFAULT_AGENT_TIMEOUT_MS;
  const fetchFn = options?.fetchFn ?? fetch;

  return async (body) => {
    if (!agentUrl) {
      return stubSummary(body);
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetchFn(`${agentUrl}/summary/generate`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        if (!res.ok) return stubSummary(body);
        const data = (await res.json()) as AgentSummaryGenerateResponse;
        if (typeof data.summary !== "string" || !data.summary.trim()) {
          return stubSummary(body);
        }
        return { summary: data.summary.trim() };
      } finally {
        clearTimeout(timer);
      }
    } catch {
      return stubSummary(body);
    }
  };
}
