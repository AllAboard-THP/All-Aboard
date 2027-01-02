import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { githubHeadingSlug, ProjectMarkdown } from "../components/features/project-markdown";

describe("githubHeadingSlug", () => {
  it("matches GitHub anchors", () => {
    expect(githubHeadingSlug("Installation")).toBe("installation");
    expect(githubHeadingSlug("Docs & Community")).toBe("docs--community");
    expect(githubHeadingSlug("TC (Technical Committee)")).toBe("tc-technical-committee");
    expect(githubHeadingSlug("Démarrage rapide")).toBe("démarrage-rapide");
  });
});

describe("ProjectMarkdown", () => {
  afterEach(cleanup);

  const readme = [
    '<p align="center"><img src="https://example.com/logo.svg"></p>',
    "",
    "- [Install](#install)",
    "",
    "## Install",
    "",
    "<details><summary>More</summary>",
    "",
    "Hidden **text**.",
    "",
    "</details>",
    "",
    "## Install",
    "",
    "[Site](https://example.com)",
  ].join("\n");

  it("leaves raw HTML out instead of showing the tags", () => {
    render(<ProjectMarkdown source={readme} />);
    const body = screen.getByTestId("project-markdown");
    expect(body.textContent).not.toContain("<");
    expect(body.textContent).toContain("Hidden text.");
    expect(body.querySelector("img")).toBeNull();
  });

  it("gives headings GitHub ids and keeps anchor links in the page", () => {
    render(<ProjectMarkdown source={readme} />);
    const body = screen.getByTestId("project-markdown");
    expect([...body.querySelectorAll("h3")].map((h) => h.id)).toEqual(["install", "install-1"]);
    const anchor = screen.getByRole("link", { name: "Install" });
    expect(anchor.getAttribute("href")).toBe("#install");
    expect(anchor.getAttribute("target")).toBeNull();
    const external = screen.getByRole("link", { name: "Site" });
    expect(external.getAttribute("target")).toBe("_blank");
    expect(external.getAttribute("rel")).toBe("noopener noreferrer nofollow");
  });
});
