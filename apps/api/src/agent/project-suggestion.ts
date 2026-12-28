/**
 * Client of the Agent for the AI help of the project form (Docs/product/projects.md,
 * slice 20). Without the Agent there is no local replacement: the form has no button.
 */
import type {
  AgentHealthResponse,
  AgentProjectSuggestBody,
  AgentProjectSuggestResponse,
} from "@allaboard/types";
import { resolveAgentBaseUrl } from "./routing.js";

/** The form gives up after 15 s; the Agent, after 13 s. */
const DEFAULT_TIMEOUT_MS = 14_000;
/** The project form waits for this answer before it shows. */
const HEALTH_TIMEOUT_MS = 1_500;
const HEALTH_MAX_AGE_MS = 60_000;

export type ProjectSuggester = {
  /** Whether the Agent answers and has a key for Claude. Checked at most once a minute. */
  available: () => Promise<boolean>;
  /** Null when the Agent gave nothing usable. */
  suggest: (body: AgentProjectSuggestBody) => Promise<AgentProjectSuggestResponse | null>;
};

export type CreateProjectSuggesterOptions = {
  agentUrl?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
};

function isSuggestion(data: unknown): data is AgentProjectSuggestResponse {
  const { summary, skills } = (data ?? {}) as Partial<AgentProjectSuggestResponse>;
  return (
    (summary === null || typeof summary === "string") &&
    Array.isArray(skills) &&
    skills.every((slug) => typeof slug === "string")
  );
}

export function createProjectSuggester(
  options: CreateProjectSuggesterOptions = {},
): ProjectSuggester {
  const agentUrl = options.agentUrl ?? resolveAgentBaseUrl();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchFn = options.fetchFn ?? fetch;
  let lastCheck: { at: number; result: Promise<boolean> } | null = null;

  async function checkHealth(): Promise<boolean> {
    try {
      const res = await fetchFn(`${agentUrl}/health`, {
        signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
      });
      return res.ok && ((await res.json()) as Partial<AgentHealthResponse>).ai === true;
    } catch {
      return false;
    }
  }

  return {
    available: async () => {
      if (!agentUrl) return false;
      if (!lastCheck || Date.now() - lastCheck.at >= HEALTH_MAX_AGE_MS) {
        lastCheck = { at: Date.now(), result: checkHealth() };
      }
      return lastCheck.result;
    },
    suggest: async (body) => {
      if (!agentUrl) return null;
      try {
        const res = await fetchFn(`${agentUrl}/projects/suggest`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) return null;
        const data: unknown = await res.json();
        return isSuggestion(data) ? data : null;
      } catch {
        return null;
      }
    },
  };
}
