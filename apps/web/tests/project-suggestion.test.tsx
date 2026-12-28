import type { Project, SuggestProjectResponse } from "@allaboard/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ProjectForm } from "@/components/features/project-form";
import { ApiRequestError } from "@/lib/map-api-error";
import { renderWithI18n } from "./i18n-test-utils";

const client = vi.hoisted(() => ({
  createProject: vi.fn(),
  fetchProjectReadme: vi.fn(),
  suggestProject: vi.fn(),
  updateProject: vi.fn(),
}));
vi.mock("@/lib/project-client", () => client);
vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const SKILLS = Array.from({ length: 12 }, (_, i) => ({
  id: `s-${i}`,
  slug: `skill-${i}`,
  label: `Skill ${i}`,
  active: true,
}));
const TEXT = "A map of the bike lanes of a city, for people who ride to work. ".repeat(3);
const SUMMARY = "A map of the bike lanes of a city.";
const CTA = "Suggest a summary and skills";

const confirm = vi.fn<(message?: string) => boolean>();
const suggests = (summary: string | null, ...skillIds: string[]) =>
  client.suggestProject.mockResolvedValue({ summary, skillIds } satisfies SuggestProjectResponse);

function show({
  initial,
  locale = "en",
  canSuggest = true,
}: { initial?: Partial<Project>; locale?: "fr" | "en"; canSuggest?: boolean } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const project = initial && ({ id: "p-1", title: "Bike map", skills: [], ...initial } as unknown as Project);
  renderWithI18n(
    <QueryClientProvider client={queryClient}>
      <ProjectForm skills={SKILLS} initial={project} canSuggest={canSuggest} />
    </QueryClientProvider>,
    { locale },
  );
}
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const click = (name: string) => fireEvent.click(button(name));
const field = (label: string) => screen.getByLabelText(label) as HTMLTextAreaElement;
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const ticked = () =>
  SKILLS.filter(({ label }) => button(label).getAttribute("aria-pressed") === "true").map(({ id }) => id);
const said = (text: string) =>
  waitFor(() => {
    const status = within(screen.getByTestId("project-suggestion")).getByRole("status");
    expect(status.textContent).toBe(text);
  });

beforeEach(() => {
  for (const fn of Object.values(client)) fn.mockReset();
  confirm.mockReset().mockReturnValue(true);
  vi.stubGlobal("confirm", confirm);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("AI help of the project form", () => {
  it("shows nothing when the help is not available", () => {
    show({ canSuggest: false });
    expect(screen.queryByRole("button", { name: CTA })).toBeNull();
    expect(screen.queryByText(/sent to an AI/)).toBeNull();
  });

  it("says that an AI reads the text, and sends nothing before the click", async () => {
    client.fetchProjectReadme.mockResolvedValue({ markdown: TEXT, path: "README.md", htmlUrl: "x" });
    show();
    expect(screen.getByText(/sent to an AI \(Claude, by Anthropic\)/)).toBeTruthy();
    type("GitHub repository (optional)", "https://github.com/acme/bike-map");
    click("Import README from GitHub");
    await waitFor(() => expect(field("Description (Markdown)").value).toBe(TEXT));
    expect(client.suggestProject).not.toHaveBeenCalled();

    suggests(SUMMARY, "s-1", "s-2");
    click(CTA);
    await said("Suggested: a summary and 2 skills. Read them before publishing.");
    expect(client.suggestProject.mock.calls).toEqual([[{ text: TEXT.trim(), locale: "en" }]]);
    expect(field("Summary").value).toBe(SUMMARY);
    expect(ticked()).toEqual(["s-1", "s-2"]);
    expect(confirm).not.toHaveBeenCalled();
    expect(client.createProject).not.toHaveBeenCalled();
  });

  it("asks in the language of the site", async () => {
    show({ locale: "fr" });
    type("Description (Markdown)", TEXT);
    suggests("Une carte des pistes cyclables.", "s-1");
    click("Proposer un résumé et des compétences");
    await said("Proposé : un résumé et 1 compétence. Relis avant de publier.");
    expect(client.suggestProject).toHaveBeenCalledWith({ text: TEXT.trim(), locale: "fr" });
  });

  it("needs 100 characters, and says so", () => {
    show();
    type("Description (Markdown)", `${"a".repeat(99)}   `);
    expect(button(CTA).disabled).toBe(true);
    expect(screen.getByText("The description needs at least 100 characters.")).toBeTruthy();
    type("Description (Markdown)", "a".repeat(100));
    expect(button(CTA).disabled).toBe(false);
    expect(screen.queryByText("The description needs at least 100 characters.")).toBeNull();
  });

  it("replaces a summary only after a yes, and shows the new one before", async () => {
    show({ initial: { summary: "My own words.", bodyMarkdown: TEXT } });
    suggests(SUMMARY, "s-1");
    confirm.mockReturnValue(false);
    click(CTA);
    await said("Suggested: 1 skill. Your summary stays as it was.");
    expect(confirm.mock.calls[0]![0]).toContain(SUMMARY);
    expect(field("Summary").value).toBe("My own words.");
    expect(ticked()).toEqual(["s-1"]);

    click(CTA);
    await said("Nothing changed: your summary stays as it was, and there is no new skill to add.");
    confirm.mockReturnValue(true);
    click(CTA);
    await said("Suggested: a summary, and no new skill. Read it before publishing.");
    expect(field("Summary").value).toBe(SUMMARY);
  });

  it("asks before replacing what was written while waiting", async () => {
    let answer!: (value: SuggestProjectResponse) => void;
    client.suggestProject.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    show({ initial: { summary: "", bodyMarkdown: TEXT } });
    click(CTA);
    await waitFor(() => expect(button("Reading your description…").disabled).toBe(true));
    type("Summary", "Typed meanwhile.");
    click("Skill 3");
    confirm.mockReturnValue(false);
    answer({ summary: SUMMARY, skillIds: ["s-1"] });
    await said("Suggested: 1 skill. Your summary stays as it was.");
    expect(field("Summary").value).toBe("Typed meanwhile.");
    expect(ticked()).toEqual(["s-1", "s-3"]);
  });

  it("adds skills up to 10, and unticks none", async () => {
    show({ initial: { summary: "", bodyMarkdown: TEXT, skills: SKILLS.slice(0, 9) } });
    // The last one is not in the list of the form.
    suggests(null, "s-0", "s-10", "s-11", "s-unknown");
    click(CTA);
    await said("Suggested: 1 skill. The text says too little for a summary.");
    expect(ticked()).toEqual([...SKILLS.slice(0, 9).map(({ id }) => id), "s-10"]);
  });

  it("puts everything back with Undo", async () => {
    show({ initial: { summary: "My own words.", bodyMarkdown: TEXT, skills: [SKILLS[4]!] } });
    suggests(SUMMARY, "s-1");
    click(CTA);
    await waitFor(() => expect(field("Summary").value).toBe(SUMMARY));
    click("Undo");
    expect(field("Summary").value).toBe("My own words.");
    expect(ticked()).toEqual(["s-4"]);
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    expect(document.activeElement).toBe(button(CTA));
  });

  it("says when the text says too little", async () => {
    show({ initial: { summary: "", bodyMarkdown: TEXT } });
    suggests(null);
    click(CTA);
    await said("This text says too little to suggest anything.");
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it.each([
    [new ApiRequestError(503, "suggestions_unavailable"), /^The suggestion did not arrive/],
    [new DOMException("", "TimeoutError"), /^The suggestion did not arrive/],
    [new ApiRequestError(429, "rate_limited"), /^No more suggestions for today/],
  ])("keeps the form as it was when it fails", async (error, message) => {
    client.suggestProject.mockRejectedValue(error);
    show({ initial: { summary: "My own words.", bodyMarkdown: TEXT, skills: [SKILLS[4]!] } });
    click(CTA);
    expect((await screen.findByRole("alert")).textContent).toMatch(message);
    expect(field("Summary").value).toBe("My own words.");
    expect(ticked()).toEqual(["s-4"]);
    // It can be tried again.
    expect(button(CTA).disabled).toBe(false);
  });
});
