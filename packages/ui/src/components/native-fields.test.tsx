import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { NativeCheck } from "./native-check";
import { NativeSelect } from "./native-select";

describe("NativeSelect", () => {
  it("keeps the native change event and value", () => {
    const onChange = vi.fn((event: { target: { value: string } }) => event.target.value);
    render(
      <NativeSelect aria-label="Niveau" defaultValue="a" onChange={onChange}>
        <option value="a">A</option>
        <option value="b">B</option>
      </NativeSelect>,
    );

    fireEvent.change(screen.getByRole("combobox", { name: "Niveau" }), { target: { value: "b" } });
    expect(onChange).toHaveReturnedWith("b");
  });
});

describe("NativeCheck", () => {
  it("is a real checkbox by default, a radio on request", () => {
    render(
      <>
        <NativeCheck aria-label="Urgent" />
        <NativeCheck type="radio" aria-label="Public" />
      </>,
    );

    const box = screen.getByRole("checkbox", { name: "Urgent" }) as HTMLInputElement;
    fireEvent.click(box);
    expect(box.checked).toBe(true);
    expect(screen.getByRole("radio", { name: "Public" })).toBeTruthy();
  });
});
