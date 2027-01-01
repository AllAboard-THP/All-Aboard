import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";

import { HelpRequestForm } from "@/components/features/help-request-form";
import { renderWithI18n } from "./i18n-test-utils";

const mockPush = vi.fn();

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => ({ push: mockPush }),
}));

const project = { id: "p-1", title: "Bike map", tags: ["typescript", "nodejs"] };
const returnTo = "/help/new?project=p-1";

let signedIn = true;
let posted: Record<string, unknown>[] = [];
let rubberduckUrl: string | null = null;
let duplicateOf: string | null = null;

beforeEach(() => {
  signedIn = true;
  rubberduckUrl = null;
  duplicateOf = null;
  posted = [];
  mockPush.mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/auth/me") {
        return signedIn ?
            Response.json({ userId: "u-1", role: "student" })
          : new Response(null, { status: 401 });
      }
      if (url === "/api/subjects") return Response.json({ items: [] });
      if (url.startsWith("/api/help-requests/similar")) return Response.json({ items: [] });
      if (url === "/api/rubberduck/redirect") return Response.json({ url: rubberduckUrl });
      posted.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      if (duplicateOf) {
        return Response.json({ error: "duplicate", existingId: duplicateOf }, { status: 409 });
      }
      // Short titles get the Rubberduck hint; a project request ignores it.
      return Response.json(
        { item: { id: "req-1" }, hints: { rubberduckEligible: true } },
        { status: 201 },
      );
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderForm(props: React.ComponentProps<typeof HelpRequestForm>) {
  renderWithI18n(
    <QueryClientProvider client={new QueryClient()}>
      <HelpRequestForm {...props} />
    </QueryClientProvider>,
  );
}

async function publish(title: string) {
  fireEvent.change(document.getElementById("help-title")!, { target: { value: title } });
  const submit = await screen.findByRole("button", { name: "Publier" });
  fireEvent.click(submit);
  await waitFor(() => expect(posted).toHaveLength(1));
}

describe("HelpRequestForm after publishing", () => {
  it("opens the request when no Rubberduck is configured", async () => {
    renderForm({});
    await publish("Aide React");
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/requests/req-1"));
    expect(document.body.textContent).not.toContain("RUBBERDUCK_URL");
  });

  it("hands a short question over to Rubberduck when it is configured", async () => {
    rubberduckUrl = "https://rubberduck.example/help";
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    renderForm({});
    await publish("Aide React");
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith(
        "https://rubberduck.example/help?requestId=req-1&title=Aide+React",
      ),
    );
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("links to the request that already has this title", async () => {
    duplicateOf = "req-0";
    renderForm({});
    await publish("Aide React");
    expect(await screen.findByText("Une demande porte déjà ce titre.")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Voir la demande existante" }).getAttribute("href"),
    ).toBe("/requests/req-0");
  });
});

describe("HelpRequestForm for a project", () => {
  it("names the project, fills its skills as tags and sends its id", async () => {
    renderForm({ project, returnTo });
    expect(screen.getByTestId("help-form-project").textContent).toContain("Bike map");
    expect((document.getElementById("help-title") as HTMLInputElement).value).toBe("");
    await publish("Review my map");
    expect(posted[0]).toMatchObject({
      title: "Review my map",
      tags: ["typescript", "nodejs"],
      projectId: "p-1",
    });
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/requests/req-1"));
  });

  it("drops the project with Remove", async () => {
    renderForm({ project, returnTo });
    fireEvent.click(screen.getByRole("button", { name: "Retirer" }));
    expect(screen.queryByTestId("help-form-project")).toBeNull();
    await publish("Ordinary request");
    expect(posted[0]).not.toHaveProperty("projectId");
  });

  it("keeps the project through login", async () => {
    signedIn = false;
    renderForm({ returnTo });
    const box = await screen.findByTestId("help-form-login-required");
    expect(box.querySelector("a")!.getAttribute("href")).toBe(
      `/login?returnTo=${encodeURIComponent(returnTo)}`,
    );
  });
});
