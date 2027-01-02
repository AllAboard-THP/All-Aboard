import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { StorybookLocaleProvider, type StorybookLocale } from "../i18n/storybook-locale";
import { getLegalPageContent, type LegalPageContent } from "./fixtures/legacy-legal-content";
import { LegalPageLayout } from "./legacy-legal-patterns";
import { LegalLinks } from "./legal-links";

afterEach(cleanup);

const show = (locale: StorybookLocale, page: React.ReactNode) =>
  render(<StorybookLocaleProvider locale={locale}>{page}</StorybookLocaleProvider>);
const hrefs = () => screen.getAllByRole("link").map((link) => link.getAttribute("href"));

describe("legal pages", () => {
  it.each<LegalPageContent["slug"]>(["cgu", "privacy", "mentions"])(
    "say the same thing in both languages: %s",
    (slug) => {
      const shape = (locale: StorybookLocale) =>
        getLegalPageContent(slug, locale).sections.map((section) => [
          section.title.split(".")[0],
          section.paragraphs.length,
          section.listItems?.length ?? 0,
        ]);
      expect(shape("en")).toEqual(shape("fr"));
    },
  );

  it("number their sections in order", () => {
    for (const slug of ["cgu", "privacy", "mentions"] as const) {
      const numbers = getLegalPageContent(slug, "fr").sections.map((s) => parseInt(s.title, 10));
      expect(numbers).toEqual(numbers.map((_, i) => i + 1));
    }
  });

  it("make their addresses clickable, without the full stop that follows", () => {
    show("fr", <LegalPageLayout content={getLegalPageContent("privacy", "fr")} />);
    expect(hrefs()).toContain("mailto:contact@allaboard.fr");
    expect(hrefs()).toContain("https://www.cnil.fr/fr/plaintes");
    expect(hrefs().filter((href) => href?.endsWith("."))).toEqual([]);
  });
});

describe("links to the legal pages", () => {
  it.each([
    ["fr" as const, ["/legal/cgu", "/legal/privacy", "/legal/mentions"]],
    ["en" as const, ["/en/legal/cgu", "/en/legal/privacy", "/en/legal/mentions"]],
  ])("keep the language: %s", (locale, expected) => {
    show(locale, <LegalLinks />);
    expect(hrefs()).toEqual(expected);
  });

  it("lead back home from a legal page, in its language", () => {
    show("en", <LegalPageLayout content={getLegalPageContent("mentions", "en")} />);
    expect(hrefs()).toContain("/en");
  });
});
