import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PlusOnes } from "./plus-ones";

describe("PlusOnes", () => {
  it("shows a received count as recognition", () => {
    render(<PlusOnes data-testid="votes" text="+3" />);
    expect(screen.getByTestId("votes").textContent).toBe("+3");
    expect(screen.getByTestId("votes").classList.contains("plus-mark")).toBe(true);
  });

  it("stays quiet when nobody gave one", () => {
    render(<PlusOnes data-testid="votes" text="Aucun +1" />);
    expect(screen.getByTestId("votes").classList.contains("plus-mark")).toBe(false);
  });
});
