import { describe, expect, it } from "vitest";

import { excerpt } from "@/lib/excerpt";

describe("excerpt", () => {
  it("drops the Markdown marks a list cannot render", () => {
    const body = [
      "## Closures",
      "Une **closure** garde ses `variables`.",
      "```javascript",
      "let count = 0;",
      "```",
      "- Voir [la doc](https://developer.mozilla.org)",
    ].join("\n");

    expect(excerpt(body)).toBe("Closures Une closure garde ses variables. Voir la doc");
  });

  it("shows the code when there is nothing else", () => {
    expect(excerpt("```js\nlet count = 0;\n```")).toBe("let count = 0;");
  });

  it("leaves code words and operators alone", () => {
    expect(excerpt("snake_case et a * b * c")).toBe("snake_case et a * b * c");
  });

  it("cuts a long text and keeps a short one", () => {
    expect(excerpt("a".repeat(300), 200)).toBe(`${"a".repeat(200)}…`);
    expect(excerpt("Court", 200)).toBe("Court");
  });

  it("returns an empty string when there is nothing", () => {
    expect(excerpt(undefined)).toBe("");
    expect(excerpt("   ")).toBe("");
  });
});
