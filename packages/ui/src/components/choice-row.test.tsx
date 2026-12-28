import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Button } from "./button";
import { ChoiceRow } from "./choice-row";

function rowWith(...selected: string[]) {
  return (
    <ChoiceRow role="group" aria-label="Matières">
      {["Ruby", "Rails", "React"].map((name) => (
        <Button key={name} variant="choice" aria-pressed={selected.includes(name)}>
          {name}
        </Button>
      ))}
    </ChoiceRow>
  );
}

describe("ChoiceRow", () => {
  it("keeps the role and the label it receives", () => {
    render(rowWith("Rails"));
    expect(screen.getByRole("group", { name: "Matières" })).toBeTruthy();
  });

  it("renders a navigation landmark on request", () => {
    render(
      <ChoiceRow as="nav" aria-label="Trier">
        <a href="/projects">Récents</a>
      </ChoiceRow>,
    );
    expect(screen.getByRole("navigation", { name: "Trier" })).toBeTruthy();
  });

  it("brings the selected choice into view, then leaves the scroll to the user", () => {
    const left = vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockReturnValue(400);
    const { rerender } = render(rowWith("React"));
    const row = screen.getByRole("group");
    expect(row.scrollLeft).toBe(400);

    row.scrollLeft = 120;
    rerender(rowWith("React"));
    expect(row.scrollLeft).toBe(120);

    rerender(rowWith("Ruby"));
    expect(row.scrollLeft).toBe(400);
    left.mockRestore();
  });

  it("brings the last one into view when a sort and a filter are both on", () => {
    const left = vi
      .spyOn(HTMLElement.prototype, "offsetLeft", "get")
      .mockImplementation(function (this: HTMLElement) {
        return this.textContent === "React" ? 400 : 0;
      });
    render(rowWith("Ruby", "React"));
    expect(screen.getByRole("group").scrollLeft).toBe(400);
    left.mockRestore();
  });
});
