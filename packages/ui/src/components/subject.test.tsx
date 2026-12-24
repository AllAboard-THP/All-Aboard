import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SubjectCell, SubjectTag } from "./subject";

describe("SubjectCell", () => {
  it("draws the icon stored with the subject", () => {
    const { container } = render(<SubjectCell label="PG" icon="Database" color="#60a5fa" />);

    expect(container.querySelector(".lucide-database")).toBeTruthy();
    expect(container.textContent).toBe("");
  });

  it("falls back to letters when the icon is unknown or missing", () => {
    const { container, rerender } = render(<SubjectCell label="KT" icon="kotlin" />);
    expect(container.textContent).toBe("KT");

    rerender(<SubjectCell label="TS" />);
    expect(container.textContent).toBe("TS");
  });
});

describe("HoneycombCell", () => {
  it("only takes the colour of the subject when it is lit", () => {
    const { container, rerender } = render(<SubjectCell label="JS" color="#facc15" />);
    const cell = () => container.firstElementChild as HTMLElement;
    expect(cell().classList.contains("honeycomb-cell--lit")).toBe(false);

    rerender(<SubjectCell label="JS" color="#facc15" lit />);
    expect(cell().classList.contains("honeycomb-cell--lit")).toBe(true);
    expect(cell().style.getPropertyValue("--node")).toBe("#facc15");
  });
});

describe("SubjectTag", () => {
  it("is the name alone: the rings belong to the rows", () => {
    const { container } = render(<SubjectTag name="PostgreSQL" />);

    expect(container.textContent).toBe("PostgreSQL");
    expect(container.querySelector(".node")).toBeNull();
  });
});
