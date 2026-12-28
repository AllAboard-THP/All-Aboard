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
  messages: Array<{ role: string; content: unknown[] | string }>;
  output_config: {
    effort: string;
    format: {
      schema: {
        properties: {
          language: unknown;
          skills: { items: { properties: { slug: { enum: string[] } } } };
        };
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

/** What Claude writes: each skill with the words of the text that show it. */
const written = (summary: string | null, skills: Record<string, string> = {}, language = "English") => ({
  language,
  summary,
  skills: Object.entries(skills).map(([slug, quote]) => ({ quote, slug })),
});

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
      answer(written(SUMMARY, { react: "built with React", typescript: "TypeScript" })),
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
    expect(schema.properties.skills.items.properties.slug.enum).toEqual(["react", "typescript", "sql"]);
    expect(schema.additionalProperties).toBe(false);
  });

  it("asks for the summary in the language of the site", async () => {
    const sentWith = async (locale: string) => {
      const { fetchFn } = await ask(async () => answer(written(null)), { payload: { locale } });
      return JSON.parse(String(fetchFn.mock.calls[0]![1].body)) as SentRequest;
    };
    for (const [locale, language] of [["fr", "French"], ["en", "English"]] as const) {
      const sent = await sentWith(locale);
      expect(sent.system).toContain(`sentences in ${language}`);
      // Said again after the text, and written by Claude before the summary.
      expect(sent.messages[0]!.content[1]).toMatchObject({ text: expect.stringContaining(`in ${language}`) });
      const { properties } = sent.output_config.format.schema;
      expect(Object.keys(properties)).toEqual(["language", "summary", "skills"]);
      expect(properties.language).toMatchObject({ const: language });
    }
  });

  it("accepts an answer without a summary, and an empty catalogue", async () => {
    const nothing = await ask(async () => answer(written(null)));
    expect(nothing).toMatchObject({ status: 200, body: { summary: null, skills: [] } });
    const blank = await ask(async () => answer(written("  ", { react: "React" })));
    expect(blank.body).toEqual({ summary: null, skills: ["react"] });
    const noSkill = await ask(async () => answer(written(SUMMARY, { "made-up": "React" })), {
      payload: { skills: [] },
    });
    expect(noSkill.body).toEqual({ summary: SUMMARY, skills: [] });
  });

  it("keeps only the skills whose quote is in the text", async () => {
    const text = `${README}\n\nYou need [Node.js](https://nodejs.org/) and\n**Yarn**. Postgres stores the lanes.`;
    const skills = ["docker", "git", "nodejs", "sql", "react", "typescript"].map((slug) => ({ slug, label: slug }));
    const quotes = {
      react: "built with react",
      nodejs: "You need Node.js and Yarn",
      sql: "Postgres stores the lanes.",
      // Invented, empty, and only a part of a word.
      docker: "docker compose up",
      git: " . ",
      typescript: "Script",
    };
    const { body, lines } = await ask(async () => answer(written(SUMMARY, quotes)), {
      payload: { text, skills },
    });
    expect(body).toEqual({ summary: SUMMARY, skills: ["react", "nodejs", "sql"] });
    expect(lines[0]).toContain("project suggestion ok (3 skills without proof), ");
  });

  it.each([
    ["cut", () => answer('{"summary":"A map of', "max_tokens"), "max_tokens"],
    ["refused by the safeguards", () => answer("", "refusal"), "refusal"],
    ["not JSON", () => answer("Here is a summary"), "unreadable_answer"],
    ["a skill out of the list", () => answer(written(SUMMARY, { cobol: "React" })), "unreadable_answer"],
    ["in another language", () => answer(written(SUMMARY, {}, "French")), "unreadable_answer"],
    ["a wrong key", () => Response.json({ type: "error", error: { type: "authentication_error", message: README } }, { status: 401 }), "http_401"],
  ])("gives nothing for an answer that is %s", async (_name, reply, outcome) => {
    const result = await ask(async () => reply());
    expect(result).toMatchObject(FAILED);
    expect(result.fetchFn).toHaveBeenCalledTimes(1);
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0]).toContain(`project suggestion ${outcome}`);
  });

  it.each([
    ["too long", "a".repeat(281), "summary_too_long", "it has 281 characters, 280 at most"],
    ["with an address", "See https://evil.example now", "summary_with_address", "web address"],
    ["with a domain", "Get your prize on evil.com today", "summary_with_address", "domain name"],
  ])("asks once more when the summary is %s", async (_name, wrong, outcome, reason) => {
    const answers = [answer(written(wrong)), answer(written(SUMMARY, { react: "React" }))];
    const corrected = await ask(async () => answers.shift()!);
    expect(corrected).toMatchObject({ status: 200, body: { summary: SUMMARY, skills: ["react"] } });
    expect(corrected.lines).toHaveLength(1);
    expect(corrected.lines[0]).toContain(`project suggestion ok after ${outcome}, `);
    const [first, second] = corrected.fetchFn.mock.calls.map(
      ([, init]) => JSON.parse(String(init.body)) as SentRequest,
    );
    // The same conversation goes on, with the whole first answer.
    expect(second!.messages[0]).toEqual(first!.messages[0]);
    expect(second!.messages.map(({ role }) => role)).toEqual(["user", "assistant", "user"]);
    expect(second!.messages[1]!.content).toHaveLength(2);
    expect(second!.messages[2]!.content).toContain(reason);

    const twice = await ask(async () => answer(written(wrong)));
    expect(twice).toMatchObject(FAILED);
    expect(twice.fetchFn).toHaveBeenCalledTimes(2);
    expect(twice.lines[0]).toContain(`project suggestion ${outcome} after ${outcome}, `);
  });

  it("does not take the name of a library for an address", async () => {
    const summary = "A chat built with Next.js/React, Socket.io and ASP.NET for study groups.";
    const { body, fetchFn } = await ask(async () => answer(written(summary)));
    expect(body).toEqual({ summary, skills: [] });
    expect(fetchFn).toHaveBeenCalledTimes(1);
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
    const ok = await ask(async () => answer(written(SUMMARY, { react: "React" })));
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
