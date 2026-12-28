import { afterEach, describe, expect, it, vi } from "vitest";
import { createProjectSuggester } from "./project-suggestion";

const agentUrl = "http://127.0.0.1:4100";
const body = {
  text: "A map of bike lanes.",
  locale: "en" as const,
  skills: [{ slug: "react", label: "React" }],
};
const suggestion = { summary: "A map of the bike lanes of a city.", skills: ["react"] };

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("agent project suggestions", () => {
  it("is not available without AGENT_URL, and calls nothing", async () => {
    vi.stubEnv("AGENT_URL", "");
    const fetchFn = vi.fn();
    const suggester = createProjectSuggester({ fetchFn });
    await expect(suggester.available()).resolves.toBe(false);
    await expect(suggester.suggest(body)).resolves.toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("is available when the Agent answers and has a key", async () => {
    const available = (reply: () => Promise<Response>) =>
      createProjectSuggester({ agentUrl, fetchFn: vi.fn(reply) }).available();
    await expect(available(async () => Response.json({ status: "ok", ai: true }))).resolves.toBe(true);
    await expect(available(async () => Response.json({ status: "ok", ai: false }))).resolves.toBe(false);
    // An Agent from before this slice.
    await expect(available(async () => Response.json({ status: "ok" }))).resolves.toBe(false);
    await expect(available(async () => new Response("", { status: 502 }))).resolves.toBe(false);
    await expect(available(async () => Promise.reject(new Error("ECONNREFUSED")))).resolves.toBe(false);
  });

  it("checks the Agent at most once a minute", async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn(async () => Response.json({ status: "ok", ai: true }));
    const suggester = createProjectSuggester({ agentUrl, fetchFn });
    await Promise.all([suggester.available(), suggester.available()]);
    vi.advanceTimersByTime(59_000);
    await suggester.available();
    expect(fetchFn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1_000);
    await suggester.available();
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("sends the text, the language and the skills", async () => {
    const fetchFn = vi.fn(async () => Response.json(suggestion));
    const suggester = createProjectSuggester({ agentUrl, fetchFn });
    await expect(suggester.suggest(body)).resolves.toEqual(suggestion);
    expect(fetchFn).toHaveBeenCalledWith(
      `${agentUrl}/projects/suggest`,
      expect.objectContaining({ method: "POST", body: JSON.stringify(body) }),
    );
  });

  it("gives null when the Agent fails, is slow or answers something else", async () => {
    const suggest = (reply: (url: unknown, init?: RequestInit) => Promise<Response>) =>
      createProjectSuggester({ agentUrl, timeoutMs: 20, fetchFn: vi.fn(reply) }).suggest(body);
    await expect(suggest(async () => new Response("{}", { status: 502 }))).resolves.toBeNull();
    await expect(suggest(async () => Response.json({ summary: 3, skills: [] }))).resolves.toBeNull();
    await expect(suggest(async () => Response.json({ summary: null, skills: [1] }))).resolves.toBeNull();
    await expect(suggest(async () => Response.json(null))).resolves.toBeNull();
    await expect(
      suggest(
        (_url, init) =>
          new Promise((_resolve, reject) => {
            init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason as Error));
          }),
      ),
    ).resolves.toBeNull();
  });
});
