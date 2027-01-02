import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PageHeader, SectionHeader } from "./page-header";

describe("PageHeader", () => {
  it("gives the page one h1 and keeps the test id on it", () => {
    render(<PageHeader title="Feed communautaire" titleTestId="feed-title" />);

    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]?.textContent).toBe("Feed communautaire");
    expect(screen.getByTestId("feed-title")).toBe(headings[0]);
  });

  it("renders the way back, the details and the actions it receives", () => {
    render(
      <PageHeader
        title="Demande"
        description="Une description"
        back={<a href="/feed">Retour au feed</a>}
        meta={<span>Bob</span>}
        actions={<button type="button">Modifier</button>}
      >
        <p>Projet lié</p>
      </PageHeader>,
    );

    expect(screen.getByRole("link", { name: "Retour au feed" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Modifier" })).toBeTruthy();
    expect(screen.getByText("Une description")).toBeTruthy();
    expect(screen.getByText("Bob")).toBeTruthy();
    expect(screen.getByText("Projet lié")).toBeTruthy();
  });
});

describe("SectionHeader", () => {
  it("puts the id on the heading so a section can point to it", () => {
    render(<SectionHeader id="answers" title="Réponses" />);

    expect(screen.getByRole("heading", { level: 2, name: "Réponses" }).id).toBe("answers");
  });
});
