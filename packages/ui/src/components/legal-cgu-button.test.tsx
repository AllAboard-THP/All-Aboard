import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { LegalCguButton } from "./legal-cgu-button";

describe("LegalCguButton", () => {
  it("opens the terms without ticking the box of its sentence", () => {
    const onClick = vi.fn();
    render(
      <label>
        <input type="checkbox" />
        J’accepte les <LegalCguButton label="conditions" ariaLabel="Lire les conditions" onClick={onClick} />
      </label>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Lire les conditions" }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.getByRole<HTMLInputElement>("checkbox").checked).toBe(false);
  });

  it("answers to Enter and Space, like a button", () => {
    const onClick = vi.fn();
    render(<LegalCguButton label="conditions" onClick={onClick} />);
    const link = screen.getByRole("button", { name: "conditions" });
    fireEvent.keyDown(link, { key: "Enter" });
    fireEvent.keyDown(link, { key: " " });
    fireEvent.keyDown(link, { key: "a" });
    expect(onClick).toHaveBeenCalledTimes(2);
  });
});
