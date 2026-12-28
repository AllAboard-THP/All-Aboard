import { createTranslator, IntlErrorCode } from "next-intl";
import { describe, expect, it } from "vitest";

import { typesetMessages } from "@/lib/typeset-messages";
import en from "@/messages/en.json";
import fr from "@/messages/fr.json";

function keysOf(value: unknown, path = ""): string[] {
  return value && typeof value === "object"
    ? Object.entries(value).flatMap(([key, child]) => keysOf(child, path ? `${path}.${key}` : key))
    : [path];
}

describe("typesetMessages", () => {
  it.each([
    ["fr", fr],
    ["en", en],
  ])("keeps every %s message readable by next-intl", (locale, messages) => {
    const broken: string[] = [];
    let current = "";
    const t = createTranslator({
      locale,
      messages: typesetMessages(messages) as Record<string, never>,
      onError: (error) => {
        if (error.code === IntlErrorCode.INVALID_MESSAGE) broken.push(current);
      },
    }) as unknown as (key: string) => string;

    for (const key of keysOf(messages)) {
      current = key;
      t(key);
    }
    expect(broken).toEqual([]);
  });

  it("ties the punctuation of nested texts to their words", () => {
    expect(typesetMessages({ auth: { noAccount: "Pas encore de compte ?" } })).toEqual({
      auth: { noAccount: "Pas encore de compte\u00a0?" },
    });
  });

  it("uses the curved apostrophe of the landing everywhere", () => {
    expect(JSON.stringify([fr, en])).not.toMatch(/\p{L}'\p{L}/u);
  });
});
