import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { MemberText } from "./member-text";

describe("MemberText", () => {
  it("keeps the text and sets the code apart", () => {
    const { container } = render(<MemberText text={"Essaie `useCallback`.\nEt relance."} />);

    expect(container.textContent).toBe("Essaie useCallback.\nEt relance.");
    expect(container.querySelector("code")?.textContent).toBe("useCallback");
  });

  it("draws a fenced block as a code block with its language", () => {
    const text = "Avant\n```javascript\nlet count = 0;\n```\nAprès";
    const { container } = render(<MemberText text={text} copyLabel="Copier" />);

    expect(screen.getByText("javascript")).toBeTruthy();
    expect(container.querySelector("pre")?.textContent).toBe("let count = 0;");
    expect(screen.getByRole("button", { name: "Copier" })).toBeTruthy();
    expect(screen.getByText("Avant")).toBeTruthy();
    expect(screen.getByText("Après")).toBeTruthy();
  });

  it("never turns the text into markup", () => {
    const { container } = render(<MemberText text={'<img src=x onerror="alert(1)">'} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toBe('<img src=x onerror="alert(1)">');
  });
});
