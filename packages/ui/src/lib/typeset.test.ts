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

  it("curves the apostrophe between two letters, not the quotes around a value", () => {
    expect(typeset("C'est quoi l'index ?")).toBe("C’est quoi l’index\u00a0?");
    expect(typeset("find('a') renvoie nil")).toBe("find('a') renvoie nil");
  });
});

describe("typesetTitle", () => {
  it("drops the marks around code", () => {
    expect(typesetTitle("Accessibilité : `alt=\"\"` ou rien")).toBe('Accessibilité\u00a0: alt="" ou rien');
  });

  it("leaves a lone backtick alone", () => {
    expect(typesetTitle("Le caractère ` en Markdown")).toBe("Le caractère ` en Markdown");
  });
});
