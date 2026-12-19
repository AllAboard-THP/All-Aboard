import { describe, expect, it } from "vitest";

import {
  ACCENTED,
  UNACCENTED,
  buildExcerpt,
  foldText,
  parseSearchQuery,
  queryTerms,
} from "./chat-search.js";

describe("chat search helpers (#241 lot 3)", () => {
  it("folds case, accents and the œ / æ ligatures", () => {
    expect(ACCENTED).toHaveLength(UNACCENTED.length);
    expect(foldText("Élève À l'École")).toBe("eleve a l'ecole");
    expect(foldText("Œuvre, cœur et ex æquo")).toBe("oeuvre, coeur et ex aequo");
  });

  it("highlights words written with a ligature when searched without", () => {
    const { excerpt, highlights } = buildExcerpt("Mon cœur de métier", queryTerms("coeur"));
    expect(highlights.map(([s, e]) => excerpt.slice(s, e))).toEqual(["cœur"]);
  });

  it("accepts queries of 2 to 200 characters", () => {
    expect(parseSearchQuery("  erreur   500 ")).toBe("erreur 500");
    expect(parseSearchQuery("a")).toBeNull();
    expect(parseSearchQuery("x".repeat(201))).toBeNull();
    expect(parseSearchQuery(["erreur"])).toBeNull();
  });

  it("keeps meaningful query words, folded", () => {
    expect(queryTerms('"Déploiement" raté -staging')).toEqual(["deploiement", "rate", "staging"]);
  });

  it("highlights matching words, accents and plurals included", () => {
    const { excerpt, highlights } = buildExcerpt(
      "Les erreurs du déploiement sont réglées",
      queryTerms("erreur deploiement"),
    );
    expect(highlights.map(([s, e]) => excerpt.slice(s, e))).toEqual(["erreurs", "déploiement"]);
  });

  it("cuts long texts around the first match, with ellipses", () => {
    const text = `${"début ".repeat(60)}la clé API expire ${"fin ".repeat(60)}`;
    const { excerpt, highlights } = buildExcerpt(text, queryTerms("clé"), 100);
    expect(excerpt.startsWith("…")).toBe(true);
    expect(excerpt.endsWith("…")).toBe(true);
    expect(excerpt.length).toBeLessThanOrEqual(102);
    expect(highlights.map(([s, e]) => excerpt.slice(s, e))).toEqual(["clé"]);
  });
});
