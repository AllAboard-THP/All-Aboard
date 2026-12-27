import type { ProjectUpdate } from "@allaboard/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ProjectUpdates } from "@/components/features/project-updates";
import { ApiRequestError } from "@/lib/map-api-error";
import { renderWithI18n } from "./i18n-test-utils";

const client = vi.hoisted(() => ({
  deleteProjectUpdate: vi.fn(),
  editProjectUpdate: vi.fn(),
  postProjectUpdate: vi.fn(),
}));
const router = { refresh: vi.fn() };
vi.mock("@/lib/project-client", () => client);
vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, ...props }: React.ComponentProps<"a">) => <a {...props}>{children}</a>,
  useRouter: () => router,
}));

beforeEach(() => {
  for (const fn of [...Object.values(client), router.refresh]) fn.mockReset().mockResolvedValue({});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const update = (id: string, author: string, more: Partial<ProjectUpdate> = {}): ProjectUpdate => ({
  id,
  body: `Text of ${id}.`,
  author: { id: author, displayName: `${author} M.` },
  createdAt: "2026-12-26T10:00:00.000Z",
  ...more,
});

function show(props: Partial<React.ComponentProps<typeof ProjectUpdates>>) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  renderWithI18n(
    <QueryClientProvider client={queryClient}>
      <ProjectUpdates
        projectId="p-1"
        updates={[]}
        viewerId=""
        canPost={false}
        canDeleteAll={false}
        {...props}
      />
    </QueryClientProvider>,
    { locale: "en" },
  );
}
const write = (value: string) =>
  fireEvent.change(screen.getByLabelText("How is the project going?"), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("ProjectUpdates", () => {
  it("shows nothing to a visitor when there is none, and the button to the team", () => {
    show({});
    expect(document.body.textContent).toBe("");
    cleanup();
    show({ canPost: true });
    expect(screen.queryByTestId("project-updates")).toBeNull();
    expect(screen.getByRole("button", { name: "Post an update" })).toBeTruthy();
  });

  it("shows the latest, then unfolds the others", () => {
    show({
      updates: [
        update("n-3", "Bob", { editedAt: "2026-12-27T10:00:00.000Z" }),
        update("n-2", "Alice"),
        update("n-1", "Alice"),
      ],
    });
    const [latest, ...earlier] = screen.getAllByTestId("project-update");
    expect(latest!.closest("details")).toBeNull();
    expect(latest!.textContent).toContain("Edited");
    expect(within(latest!).getByRole("link", { name: "Bob M." }).getAttribute("href")).toBe(
      "/users/Bob",
    );
    expect(earlier.map((one) => one.closest("details")?.open)).toEqual([false, false]);
    expect(screen.getByText("Show the 2 earlier updates")).toBeTruthy();
    expect(screen.queryAllByRole("button")).toEqual([]);
  });

  it("offers to edit one's own, and to delete what one may", () => {
    const updates = [update("n-2", "Bob"), update("n-1", "Alice")];
    const actions = () =>
      screen
        .getAllByTestId("project-update")
        .map((one) => [...one.querySelectorAll("button")].map((button) => button.textContent));
    show({ updates, viewerId: "Bob", canPost: true });
    expect(actions()).toEqual([["Edit", "Delete"], []]);
    cleanup();
    show({ updates, viewerId: "Alice", canPost: true, canDeleteAll: true });
    expect(actions()).toEqual([["Delete"], ["Edit", "Delete"]]);
    cleanup();
    // Bob left the team.
    show({ updates, viewerId: "Bob" });
    expect(actions()).toEqual([["Delete"], []]);
  });

  it("posts a text of 10 characters or more, and says why it was refused", async () => {
    show({ canPost: true });
    click("Post an update");
    write("  Too short ");
    const publish = () => screen.getByRole("button", { name: "Publish" }) as HTMLButtonElement;
    expect(publish().disabled).toBe(true);
    write("  Version 2 is online.\n");
    client.postProjectUpdate.mockRejectedValueOnce(new ApiRequestError(429, "rate_limited"));
    click("Publish");
    expect((await screen.findByRole("alert")).textContent).toContain("3 updates in 24 hours");
    expect(router.refresh).not.toHaveBeenCalled();
    click("Publish");
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(client.postProjectUpdate).toHaveBeenLastCalledWith("p-1", "Version 2 is online.");
    expect(screen.queryByTestId("project-update-dialog")).toBeNull();
  });

  it("starts from the text to correct, and asks before deleting", async () => {
    show({ updates: [update("n-1", "Bob")], viewerId: "Bob", canPost: true });
    click("Edit");
    expect(
      (screen.getByLabelText("How is the project going?") as HTMLTextAreaElement).value,
    ).toBe("Text of n-1.");
    write("Another text.");
    click("Save");
    await waitFor(() =>
      expect(client.editProjectUpdate).toHaveBeenCalledWith("p-1", "n-1", "Another text."),
    );
    await waitFor(() => expect(screen.queryByTestId("project-update-dialog")).toBeNull());

    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    click("Delete");
    expect(client.deleteProjectUpdate).not.toHaveBeenCalled();
    click("Delete");
    await waitFor(() => expect(client.deleteProjectUpdate).toHaveBeenCalledWith("p-1", "n-1"));
    expect(confirm).toHaveBeenCalledTimes(2);
  });
});
