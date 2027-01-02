import { describe, expect, it } from "vitest";

import { cn } from "./utils";

describe("cn", () => {
  it("merges tailwind classes with last wins", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
  });

  it("handles conditional classes", () => {
    const hidden = false as boolean;
    expect(cn("base", hidden && "hidden", "extra")).toBe("base extra");
  });

  it("lets a component drop the shared gutter", () => {
    expect(cn("px-(--gutter)", "px-0")).toBe("px-0");
  });

  it("keeps a type-scale class next to a colour, and merges two sizes", () => {
    expect(cn("text-title", "text-foreground")).toBe("text-title text-foreground");
    expect(cn("text-heading", "text-title")).toBe("text-title");
    expect(cn("text-heading", "text-sm")).toBe("text-sm");
  });
});
