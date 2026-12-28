import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SearchField } from "./search-field";

describe("SearchField", () => {
  it("sends the search from the button inside its frame", () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <SearchField aria-label="Rechercher dans le feed" submitLabel="Rechercher" defaultValue="zod" />
      </form>,
    );
    expect(screen.getByRole<HTMLInputElement>("searchbox").value).toBe("zod");
    fireEvent.click(screen.getByRole("button", { name: "Rechercher" }));
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("has no button of its own when the list filters as you type", () => {
    render(
      <SearchField aria-label="Rechercher">
        <button type="button">Effacer</button>
      </SearchField>,
    );
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Effacer"]);
  });

  it("disables the field and its button together", () => {
    render(<SearchField aria-label="Rechercher" submitLabel="Envoyer" disabled />);
    expect(screen.getByRole<HTMLInputElement>("searchbox").disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>("button").disabled).toBe(true);
  });
});
