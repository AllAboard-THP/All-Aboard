import { describe, expect, it } from "vitest";

import { typeset, typesetTitle } from "./typeset";

describe("typeset", () => {
  it("ties French punctuation to its word", () => {
    expect(typeset("Tu as un exemple ?")).toBe("Tu as un exemple\u00a0?");
    expect(typeset("On dit « bonjour » !")).toBe("On dit «\u00a0bonjour\u00a0»\u00a0!");
  });

  it("ties a one-letter word to the next one", () => {
    expect(typeset("Une passkey à retenir")).toBe("Une passkey à\u00a0retenir");
    expect(typeset("Il y a une piste")).toBe("Il y\u00a0a\u00a0une piste");
  });

  it("leaves other spaces alone", () => {
    expect(typeset("Voilà déjà : b c?")).toBe("Voilà déjà\u00a0: b c?");
  });
});

describe("typesetTitle", () => {
  it("curves the apostrophes of a title", () => {
    expect(typesetTitle("C'est quoi l'index ?")).toBe("C’est quoi l’index\u00a0?");
  });

  it("keeps the quotes around a value", () => {
    expect(typesetTitle("find('a') renvoie nil")).toBe("find('a') renvoie nil");
  });
});
