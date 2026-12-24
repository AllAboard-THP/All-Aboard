import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ProfileAvatarField } from "@/components/features/profile-avatar-field";
import { renderWithI18n } from "./i18n-test-utils";

const refresh = vi.fn();

vi.mock("@/i18n/navigation", () => ({ useRouter: () => ({ refresh }) }));

// jsdom has no canvas: the crop itself is covered by the end-to-end test.
vi.mock("@allaboard/ui/lib/crop-image", async (importActual) => ({
  ...(await importActual<object>()),
  getCroppedImageBlob: vi.fn(
    async () => new Blob(["cropped"], { type: "image/jpeg" }),
  ),
}));

const fetchMock = vi.fn();

function renderField(initialUrl?: string) {
  const { container } = renderWithI18n(
    <QueryClientProvider client={new QueryClient()}>
      <ProfileAvatarField name="Bob Dev" initialUrl={initialUrl} />
    </QueryClientProvider>,
  );
  return {
    choose: (file: File) =>
      fireEvent.change(container.querySelector('input[type="file"]')!, {
        target: { files: [file] },
      }),
  };
}

/** Picks a photo, then confirms the crop as soon as the photo is loaded. */
async function sendPhoto(choose: (file: File) => void) {
  choose(new File(["photo"], "me.png", { type: "image/png" }));
  const dialog = await screen.findByRole("dialog");
  const image = dialog.querySelector("img")!;
  Object.defineProperties(image, {
    naturalWidth: { value: 800 },
    naturalHeight: { value: 600 },
  });
  fireEvent.load(image);
  fireEvent.click(screen.getByRole("button", { name: "Enregistrer la photo" }));
}

beforeEach(() => {
  refresh.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  URL.createObjectURL = vi.fn(() => "blob:photo");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ProfileAvatarField", () => {
  it("saves the cropped photo, then offers to change or remove it", async () => {
    fetchMock.mockResolvedValue(Response.json({ avatarUrl: "https://api/a.webp" }));
    const { choose } = renderField();
    expect(screen.queryByRole("button", { name: "Retirer la photo" })).toBeNull();

    await sendPhoto(choose);

    expect((await screen.findByRole("status")).textContent).toBe("Photo enregistrée.");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/users/me/avatar");
    expect(init.method).toBe("POST");
    expect((init.body as FormData).get("file")).toBeInstanceOf(Blob);
    expect(refresh).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Changer la photo" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retirer la photo" })).toBeTruthy();
  });

  it("removes the photo", async () => {
    fetchMock.mockResolvedValue(Response.json({ ok: true }));
    renderField("https://api/a.webp");

    fireEvent.click(screen.getByRole("button", { name: "Retirer la photo" }));

    expect((await screen.findByRole("status")).textContent).toBe("Photo retirée.");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/users/me/avatar",
      expect.objectContaining({ method: "DELETE" }),
    );
    expect(refresh).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Choisir une photo" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retirer la photo" })).toBeNull();
  });

  it("says why a photo was refused and keeps the current one", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ error: "image_too_small" }, { status: 400 }),
    );
    const { choose } = renderField("https://api/a.webp");

    await sendPhoto(choose);

    expect((await screen.findByRole("alert")).textContent).toContain("trop petite");
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Retirer la photo" })).toBeTruthy();
  });

  it("does not blame the photo when the network fails", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    renderField("https://api/a.webp");
    fireEvent.click(screen.getByRole("button", { name: "Retirer la photo" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Une erreur inattendue s’est produite.",
    );
  });

  it("refuses a file over 5 MB before the crop", async () => {
    const { choose } = renderField();
    const file = new File(["x"], "big.png", { type: "image/png" });
    Object.defineProperty(file, "size", { value: 5 * 1024 * 1024 + 1 });
    choose(file);
    await waitFor(() =>
      expect(screen.getByText("Cette photo dépasse 5 Mo.")).toBeTruthy(),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
