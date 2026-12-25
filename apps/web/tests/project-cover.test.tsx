import type { Project } from "@allaboard/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AdminProjectReportActions } from "@/components/features/admin-project-report-actions";
import { ProjectCoverRemoveButton } from "@/components/features/project-cover-remove-button";
import { ProjectForm } from "@/components/features/project-form";
import { ApiRequestError } from "@/lib/map-api-error";
import { COVER_MAX_BYTES, coverErrorOf, coverSrc } from "@/lib/project-cover";
import { renderWithI18n } from "./i18n-test-utils";

const createProject = vi.fn();
const updateProject = vi.fn();
const uploadProjectCover = vi.fn();
const removeProjectCover = vi.fn();
const updateAdminProjectReport = vi.fn();
const push = vi.fn();
const replace = vi.fn();
const refresh = vi.fn();

vi.mock("@/lib/project-client", () => ({
  createProject: (...args: unknown[]) => createProject(...args),
  updateProject: (...args: unknown[]) => updateProject(...args),
  uploadProjectCover: (...args: unknown[]) => uploadProjectCover(...args),
  removeProjectCover: (...args: unknown[]) => removeProjectCover(...args),
  updateAdminProjectReport: (...args: unknown[]) => updateAdminProjectReport(...args),
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => ({ push, replace, refresh }),
}));

/** jsdom does not decode pictures: their size is what the test says. */
let pictureSize: { width: number; height: number } | null;
class FakeImage {
  onload?: () => void;
  onerror?: () => void;
  naturalWidth = pictureSize?.width ?? 0;
  naturalHeight = pictureSize?.height ?? 0;
  set src(_url: string) {
    queueMicrotask(() => (pictureSize ? this.onload?.() : this.onerror?.()));
  }
}

const saved = {
  id: "p-1",
  title: "Bike map",
  summary: "A map of bike lanes.",
  skills: [],
  cover: { version: "v-1", alt: "A map" },
} as unknown as Project;

function show(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  renderWithI18n(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>, {
    locale: "en",
  });
}

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const picture = (type = "image/png", size = 1000) => {
  const file = new File(["x"], "cover", { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
};
const choose = (file: File) =>
  fireEvent.change(screen.getByTestId("project-cover-input"), { target: { files: [file] } });
const preview = () => screen.queryByTestId("project-cover-preview")?.getAttribute("src");

beforeEach(() => {
  for (const fn of [
    createProject,
    updateProject,
    uploadProjectCover,
    removeProjectCover,
    updateAdminProjectReport,
    push,
    replace,
    refresh,
  ]) {
    fn.mockReset();
  }
  createProject.mockResolvedValue({ item: { id: "p-new" } });
  updateProject.mockResolvedValue({ item: { id: "p-1" } });
  pictureSize = { width: 1600, height: 1200 };
  vi.stubGlobal("Image", FakeImage);
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("cover in the project form", () => {
  function fillNew() {
    show(<ProjectForm skills={[]} />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Bike map" } });
    fireEvent.change(screen.getByLabelText("Summary"), {
      target: { value: "A map of bike lanes." },
    });
  }

  it("creates the project, then sends the picture", async () => {
    fillNew();
    // No description to write before there is a picture.
    expect(screen.queryByLabelText("Description of the image (optional)")).toBeNull();
    const file = picture();
    choose(file);
    await waitFor(() => expect(preview()).toBe("blob:preview"));
    fireEvent.change(screen.getByLabelText("Description of the image (optional)"), {
      target: { value: " A map " },
    });
    click("Publish project");
    await waitFor(() => expect(push).toHaveBeenCalledWith("/projects/p-new"));
    expect(createProject.mock.calls[0]![0]).toMatchObject({ coverAlt: "A map" });
    expect(uploadProjectCover).toHaveBeenCalledWith("p-new", file);
  });

  it("opens the edit page when the picture of a new project is refused", async () => {
    uploadProjectCover.mockRejectedValue(new ApiRequestError(413, "image_too_large"));
    fillNew();
    choose(picture());
    await waitFor(() => expect(preview()).toBeTruthy());
    click("Publish project");
    // Not a second project if the form is sent again.
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith("/projects/p-new/edit?cover=tooLarge"),
    );
    expect(push).not.toHaveBeenCalled();
    cleanup();
    show(<ProjectForm skills={[]} initial={saved} coverError="tooLarge" />);
    expect(screen.getByRole("alert").textContent).toMatch(/saved, but not the image.*5 MB/);
  });

  it("says it on the spot when editing, and lets the member try again", async () => {
    uploadProjectCover.mockRejectedValueOnce(new Error("offline"));
    show(<ProjectForm skills={[]} initial={saved} />);
    choose(picture());
    await waitFor(() => expect(preview()).toBe("blob:preview"));
    click("Save");
    expect((await screen.findByRole("alert")).textContent).toMatch(/could not be sent/);
    expect(push).not.toHaveBeenCalled();
    click("Save");
    await waitFor(() => expect(push).toHaveBeenCalledWith("/projects/p-1"));
  });

  it.each([
    ["another format", "image/gif", 1000, { width: 1600, height: 900 }, /JPG, PNG or WebP/],
    ["a heavy file", "image/png", COVER_MAX_BYTES + 1, { width: 1600, height: 900 }, /5 MB/],
    ["a small picture", "image/png", 1000, { width: 799, height: 900 }, /800 × 450/],
    ["a broken file", "image/png", 1000, null, /cannot be read/],
  ])("refuses %s before sending", async (_name, type, size, dimensions, text) => {
    pictureSize = dimensions;
    show(<ProjectForm skills={[]} initial={saved} />);
    choose(picture(type, size));
    expect((await screen.findByRole("alert")).textContent).toMatch(text);
    // The current cover stays.
    expect(preview()).toBe("/api/projects/p-1/cover/v-1");
    click("Save");
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(uploadProjectCover).not.toHaveBeenCalled();
  });

  it("removes the saved cover once confirmed", async () => {
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    show(<ProjectForm skills={[]} initial={saved} />);
    click("Remove the cover");
    expect(removeProjectCover).not.toHaveBeenCalled();
    click("Remove the cover");
    await waitFor(() => expect(preview()).toBeUndefined());
    expect(removeProjectCover).toHaveBeenCalledWith("p-1");
  });

  it("tells the owner that moderation removed it, until they choose another", async () => {
    show(
      <ProjectForm
        skills={[]}
        initial={{ ...saved, cover: undefined, coverRemovedByModeration: true }}
      />,
    );
    expect(screen.getByTestId("project-cover-moderated").textContent).toMatch(/moderation/);
    choose(picture());
    await waitFor(() => expect(preview()).toBeTruthy());
    expect(screen.queryByTestId("project-cover-moderated")).toBeNull();
  });
});

describe("cover removed by an admin", () => {
  it("from the project page", async () => {
    show(<ProjectCoverRemoveButton projectId="p-1" />);
    click("Remove the cover");
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(removeProjectCover).toHaveBeenCalledWith("p-1");
  });

  it("from a report, only while the project shows it", async () => {
    updateAdminProjectReport.mockRejectedValue(new ApiRequestError(409, "cover_changed"));
    show(<AdminProjectReportActions reportId="r-1" status="open" projectDeleted={false} canRemoveCover />);
    click("Remove the cover");
    expect((await screen.findByRole("alert")).textContent).toMatch(/cover changed/);
    expect(updateAdminProjectReport).toHaveBeenCalledWith("r-1", {
      status: "resolved",
      removeCover: true,
    });
    cleanup();
    show(<AdminProjectReportActions reportId="r-1" status="open" projectDeleted={false} />);
    expect(screen.queryByRole("button", { name: "Remove the cover" })).toBeNull();
  });
});

it("builds addresses on the site, and reads the codes of the API", () => {
  expect(coverSrc("p-1", "v-1")).toBe("/api/projects/p-1/cover/v-1");
  expect(coverSrc("p-1", "v-1", "thumb")).toBe("/api/projects/p-1/cover/v-1?format=thumb");
  expect(coverErrorOf("image_too_small")).toBe("tooSmall");
  expect(coverErrorOf("rate_limited")).toBe("tooMany");
  expect(coverErrorOf("forbidden")).toBe("unknown");
  expect(coverErrorOf(undefined)).toBe("unknown");
});
