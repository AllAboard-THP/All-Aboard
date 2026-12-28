import { describe, expect, it, vi } from "vitest";
import { buildApp } from "./app.js";

const README =
  "# Bike map\n\nA map of the bike lanes of a city, built with React and TypeScript for people who ride to work.";
const SKILLS = [
  { slug: "react", label: "React" },
  { slug: "typescript", label: "TypeScript" },
  { slug: "sql", label: "SQL" },
];
const SUMMARY = "A map of the bike lanes of a city, for people who ride to work.";

/** What these tests read in the request sent to Claude. */
type SentRequest = {
  model: string;
  system: string;
  tools?: unknown;
  messages: Array<{ content: unknown[] }>;
  output_config: {
    effort: string;
    format: {
      schema: {
        properties: { skills: { items: { enum: string[] } } };
        additionalProperties: boolean;
      };
    };
  };
};

/** An answer of the Messages API. Thinking comes first, as it can with Haiku 5.5. */
function answer(content: unknown, stopReason = "end_turn") {
  const text = typeof content === "string" ? content : JSON.stringify(content);
  return Response.json({
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: "claude-haiku-5-5",
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { input_tokens: 900, output_tokens: 60 },
    content: [
      { type: "thinking", thinking: "", signature: "sig" },
      { type: "text", text },
    ],
  });
}

async function ask(
  reply: (url: string, init: RequestInit) => Promise<Response>,
  { payload = {}, timeoutMs }: { payload?: Record<string, unknown>; timeoutMs?: number } = {},
) {
  const fetchFn = vi.fn(reply);
  const lines: string[] = [];
  const app = await buildApp({
    projectSuggest: {
      anthropicApiKey: "test-key",
      fetchFn: fetchFn as unknown as typeof fetch,
      timeoutMs,
      log: (line) => lines.push(line),
    },
  });
  const res = await app.inject({
    method: "POST",
    url: "/projects/suggest",
    payload: { text: README, locale: "en", skills: SKILLS, ...payload },
  });
  await app.close();
  return { status: res.statusCode, body: JSON.parse(res.payload) as unknown, fetchFn, lines };
}

const FAILED = { status: 502, body: { error: "suggestion_failed" } };

describe("POST /projects/suggest", () => {
  it("sends the text as a document, with the catalogue and no tool", async () => {
    const { status, body, fetchFn } = await ask(async () =>
      answer({ summary: SUMMARY, skills: ["react", "typescript"] }),
    );
    expect(status).toBe(200);
    expect(body).toEqual({ summary: SUMMARY, skills: ["react", "typescript"] });

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(String(url)).toBe("https://api.anthropic.com/v1/messages");
    const sent = JSON.parse(String(init.body)) as SentRequest;
    expect(sent.model).toBe("claude-haiku-5-5");
    expect(sent.output_config.effort).toBe("low");
    expect(sent.tools).toBeUndefined();
    expect(sent.messages).toHaveLength(1);
    expect(sent.messages[0]!.content[0]).toEqual({
      type: "document",
      source: { type: "text", media_type: "text/plain", data: README },
    });
    // The text is only there, never next to the instructions.
    expect(sent.system).not.toContain("Bike map");
    expect(sent.system).toContain("typescript: TypeScript");
    const { schema } = sent.output_config.format;
    expect(schema.properties.skills.items.enum).toEqual(["react", "typescript", "sql"]);
    expect(schema.additionalProperties).toBe(false);
  });

  it("asks for the summary in the language of the site", async () => {
    const sentWith = async (locale: string) => {
      const { fetchFn } = await ask(async () => answer({ summary: null, skills: [] }), {
        payload: { locale },
      });
      return (JSON.parse(String(fetchFn.mock.calls[0]![1].body)) as SentRequest).system;
    };
    expect(await sentWith("fr")).toContain("sentences in French");
    expect(await sentWith("en")).toContain("sentences in English");
  });

  it("accepts an answer without a summary, and an empty catalogue", async () => {
    const nothing = await ask(async () => answer({ summary: null, skills: [] }));
    expect(nothing).toMatchObject({ status: 200, body: { summary: null, skills: [] } });
    const blank = await ask(async () => answer({ summary: "  ", skills: ["sql"] }));
    expect(blank.body).toEqual({ summary: null, skills: ["sql"] });
    const noSkill = await ask(async () => answer({ summary: SUMMARY, skills: ["made-up"] }), {
      payload: { skills: [] },
    });
    expect(noSkill.body).toEqual({ summary: SUMMARY, skills: [] });
  });

  it.each([
    ["cut", () => answer('{"summary":"A map of', "max_tokens"), "max_tokens"],
    ["refused by the safeguards", () => answer("", "refusal"), "refusal"],
    ["not JSON", () => answer("Here is a summary"), "unreadable_answer"],
    ["a skill out of the list", () => answer({ summary: SUMMARY, skills: ["cobol"] }), "unreadable_answer"],
    ["too long", () => answer({ summary: "a".repeat(281), skills: [] }), "summary_too_long"],
    ["with an address", () => answer({ summary: "See https://evil.example now", skills: [] }), "summary_with_address"],
    ["with a domain", () => answer({ summary: "Get your prize on evil.com today", skills: [] }), "summary_with_address"],
    ["a wrong key", () => Response.json({ type: "error", error: { type: "authentication_error", message: README } }, { status: 401 }), "http_401"],
  ])("gives nothing for an answer that is %s", async (_name, reply, outcome) => {
    const result = await ask(async () => reply());
    expect(result).toMatchObject(FAILED);
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0]).toContain(`project suggestion ${outcome}`);
  });

  it("does not take the name of a library for an address", async () => {
    const summary = "A chat built with Next.js/React, Socket.io and ASP.NET for study groups.";
    const { body } = await ask(async () => answer({ summary, skills: [] }));
    expect(body).toEqual({ summary, skills: [] });
  });

  it("gives up when Claude is too slow", async () => {
    const result = await ask(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal!.addEventListener("abort", () => reject(new DOMException("", "AbortError")));
        }),
      { timeoutMs: 30 },
    );
    expect(result).toMatchObject(FAILED);
    expect(result.lines[0]).toContain("project suggestion timeout");
  });

  it("logs the duration, the size and the outcome, never the text", async () => {
    const ok = await ask(async () => answer({ summary: SUMMARY, skills: ["react"] }));
    expect(ok.lines).toEqual([
      expect.stringMatching(
        new RegExp(`^agent: project suggestion ok, \\d+ ms, ${README.length} characters$`),
      ),
    ]);
    const wrong = await ask(async () => answer(README));
    expect(wrong.lines.join()).not.toContain("Bike");
  });

  it("needs a key and a valid body", async () => {
    const app = await buildApp({ projectSuggest: { anthropicApiKey: " " } });
    const payload = { text: README, locale: "en", skills: SKILLS };
    const noKey = await app.inject({ method: "POST", url: "/projects/suggest", payload });
    expect(noKey.statusCode).toBe(503);
    expect(JSON.parse(noKey.payload)).toEqual({ error: "ai_unavailable" });
    for (const wrong of [{ text: "" }, { text: "a".repeat(20_001) }, { locale: "de" }, { skills: null }]) {
      const res = await app.inject({
        method: "POST",
        url: "/projects/suggest",
        payload: { ...payload, ...wrong },
      });
      expect(res.statusCode).toBe(400);
    }
    await app.close();
  });
});
