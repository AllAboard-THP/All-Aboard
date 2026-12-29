import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";

import { CopyLinkButton } from "@/components/features/copy-link-button";
import { renderWithI18n } from "./i18n-test-utils";

function withClipboard(writeText: (text: string) => Promise<void>) {
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
}

describe("CopyLinkButton", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    window.history.replaceState(null, "", "/");
  });

  it("copies the address of the page, and nothing after it", async () => {
    const writeText = vi.fn(async () => {});
    withClipboard(writeText);
    window.history.replaceState(null, "", "/missions/m1?from=mail#top");
    renderWithI18n(<CopyLinkButton />);
    fireEvent.click(screen.getByTestId("copy-link"));
    expect(await screen.findByText("Lien copié")).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/missions/m1`);
  });

  it("says so when the browser refuses", async () => {
    withClipboard(async () => {
      throw new Error("denied");
    });
    renderWithI18n(<CopyLinkButton />);
    fireEvent.click(screen.getByTestId("copy-link"));
    expect(await screen.findByText(/Copie impossible/)).toBeTruthy();
  });
});
