import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { AuthMeResponse } from "@allaboard/types";

import { HelpRequestEditForm } from "@/components/features/help-request-edit-form";
import { HelpRequestOwnerActions } from "@/components/features/help-request-owner-actions";
import { HelpRequestDetailClient } from "@/components/features/help-request-detail-client";
import { renderWithI18n } from "./i18n-test-utils";

const updateHelpRequest = vi.fn();
const deleteHelpRequest = vi.fn();
const updateResponse = vi.fn();
const deleteResponse = vi.fn();
const requestMentorHelp = vi.fn();

vi.mock("@/lib/help-request-client", () => ({
  updateHelpRequest: (...args: unknown[]) => updateHelpRequest(...args),
  deleteHelpRequest: (...args: unknown[]) => deleteHelpRequest(...args),
  updateResponse: (...args: unknown[]) => updateResponse(...args),
  deleteResponse: (...args: unknown[]) => deleteResponse(...args),
  requestMentorHelp: (...args: unknown[]) => requestMentorHelp(...args),
  suggestHelpRequestTags: vi.fn(),
}));

vi.mock("@/components/features/reply-notifications", () => ({
  ReplyNotifications: ({ wanted }: { wanted: boolean }) => <p>reply notifications: {String(wanted)}</p>,
}));

const mockPush = vi.fn();

vi.mock("@/i18n/navigation", () => ({
  Link: ({
    children,
    href,
  }: {
    children: React.ReactNode;
    href: string;
  }) => <a href={href}>{children}</a>,
  useRouter: () => ({ push: mockPush }),
}));

const authorId = "user-author-uuid";
const requestId = "req-1";

const initialItem = {
  id: requestId,
  title: "Original title",
  authorId,
  createdAt: "2026-06-01T10:00:00.000Z",
  tags: ["rails", "mentor"],
};

const initialDetail = {
  item: initialItem,
  responses: [
    {
      id: "resp-1",
      helpRequestId: requestId,
      body: "First reply",
      authorId,
      createdAt: "2026-06-01T11:00:00.000Z",
    },
    {
      id: "resp-2",
      helpRequestId: requestId,
      body: "Other user reply",
      authorId: "other-user",
      createdAt: "2026-06-01T12:00:00.000Z",
    },
  ],
};

function renderWithQuery(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return renderWithI18n(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  );
}

/** Same fields as the API: the account id is `userId`, there is no `id`. */
function mockAuthMe(userId: string | null) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/auth/me")) {
        if (!userId) {
          return new Response(null, { status: 401 });
        }
        const me: AuthMeResponse = {
          userId,
          role: "student",
          displayName: "Bob Dev",
        };
        return Response.json(me);
      }
      if (url.includes("/api/subjects")) {
        return Response.json({
          items: [
            {
              id: "subject-1",
              name: "Rails",
              slug: "rails",
              icon: "R",
              accentColor: "#6366f1",
              postsCount: 0,
            },
          ],
        });
      }
      if (url.includes("/api/help-requests/")) {
        return Response.json(initialDetail);
      }
      return new Response(null, { status: 404 });
    }),
  );
}

describe("HelpRequestEditForm", () => {
  beforeEach(() => {
    updateHelpRequest.mockReset();
    mockPush.mockReset();
    updateHelpRequest.mockResolvedValue({ item: initialItem });
    mockAuthMe(authorId);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("submits updated title and tags for the author", async () => {
    renderWithQuery(
      <HelpRequestEditForm requestId={requestId} initialItem={initialItem} />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("help-request-edit-form")).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText("Titre de la demande"), {
      target: { value: "Updated title" },
    });
    fireEvent.change(screen.getByLabelText("Tags (séparés par une virgule)"), {
      target: { value: "nextjs" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

    await waitFor(() => {
      expect(updateHelpRequest).toHaveBeenCalledWith(
        requestId,
        expect.objectContaining({
          title: "Updated title",
          tags: ["nextjs"],
        }),
      );
      expect(mockPush).toHaveBeenCalledWith(`/requests/${requestId}`);
    });
  });

  it("shows forbidden state for non-author", async () => {
    mockAuthMe("other-user");
    renderWithQuery(
      <HelpRequestEditForm requestId={requestId} initialItem={initialItem} />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("help-edit-forbidden")).toBeTruthy();
    });
  });
});

describe("HelpRequestOwnerActions", () => {
  beforeEach(() => {
    deleteHelpRequest.mockReset();
    updateHelpRequest.mockReset();
    requestMentorHelp.mockReset();
    mockPush.mockReset();
    deleteHelpRequest.mockResolvedValue(undefined);
    updateHelpRequest.mockResolvedValue({
      item: { ...initialItem, status: "resolved" },
    });
    requestMentorHelp.mockResolvedValue({
      item: { ...initialItem, mentorHelpRequested: true },
    });
    mockAuthMe(authorId);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("deletes request after confirmation", async () => {
    renderWithQuery(
      <HelpRequestOwnerActions requestId={requestId} authorId={authorId} />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("help-request-owner-actions")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("help-request-delete-button"));
    fireEvent.click(screen.getByTestId("help-request-delete-confirm-button"));

    await waitFor(() => {
      expect(deleteHelpRequest).toHaveBeenCalledWith(requestId);
      expect(mockPush).toHaveBeenCalledWith("/");
    });
  });

  it("marks request as resolved", async () => {
    renderWithQuery(
      <HelpRequestOwnerActions requestId={requestId} authorId={authorId} />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("help-request-resolve-button")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("help-request-resolve-button"));

    await waitFor(() => {
      expect(updateHelpRequest).toHaveBeenCalledWith(requestId, {
        status: "resolved",
      });
    });
  });

  it("requests mentor help", async () => {
    renderWithQuery(
      <HelpRequestOwnerActions requestId={requestId} authorId={authorId} />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("help-request-mentor-button")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("help-request-mentor-button"));

    await waitFor(() => {
      expect(requestMentorHelp).toHaveBeenCalledWith(requestId);
      expect(
        screen.getByTestId("help-request-mentor-requested-badge"),
      ).toBeTruthy();
    });
  });

  it("offers notifications of replies only while the request is open", async () => {
    const { rerender } = renderWithQuery(
      <HelpRequestOwnerActions requestId={requestId} authorId={authorId} />,
    );
    expect(await screen.findByText("reply notifications: true")).toBeTruthy();
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <HelpRequestOwnerActions requestId={requestId} authorId={authorId} status="resolved" />
      </QueryClientProvider>,
    );
    await screen.findByTestId("help-request-resolved-badge");
    expect(screen.queryByText(/reply notifications/)).toBeNull();
  });

  it("renders nothing for non-author", async () => {
    mockAuthMe("other-user");
    renderWithQuery(
      <HelpRequestOwnerActions requestId={requestId} authorId={authorId} />,
    );

    await waitFor(() => {
      expect(screen.queryByTestId("help-request-owner-actions")).toBeNull();
    });
  });
});

describe("HelpRequestDetailClient response CRUD", () => {
  beforeEach(() => {
    updateResponse.mockReset();
    deleteResponse.mockReset();
    updateResponse.mockResolvedValue({
      item: { ...initialDetail.responses![0], body: "Edited reply" },
    });
    deleteResponse.mockResolvedValue(undefined);
    mockAuthMe(authorId);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("edits an owned response", async () => {
    renderWithQuery(
      <HelpRequestDetailClient
        requestId={requestId}
        initialDetail={initialDetail}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("response-item-owned")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("response-edit-button"));
    fireEvent.change(screen.getByTestId("response-edit-textarea"), {
      target: { value: "Edited reply" },
    });
    fireEvent.click(screen.getByTestId("response-save-button"));

    await waitFor(() => {
      expect(updateResponse).toHaveBeenCalledWith(requestId, "resp-1", {
        body: "Edited reply",
      });
    });
  });

  it("deletes an owned response after confirmation", async () => {
    renderWithQuery(
      <HelpRequestDetailClient
        requestId={requestId}
        initialDetail={initialDetail}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("response-delete-button")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("response-delete-button"));
    fireEvent.click(screen.getByTestId("response-delete-confirm-button"));

    await waitFor(() => {
      expect(deleteResponse).toHaveBeenCalledWith(requestId, "resp-1");
    });
  });
});

describe("HelpRequestDetailClient code in a reply", () => {
  beforeEach(() => {
    updateResponse.mockReset();
    updateResponse.mockResolvedValue({ item: initialDetail.responses[0] });
    mockAuthMe(authorId);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const withCode = {
    ...initialDetail,
    responses: [
      {
        ...initialDetail.responses[0]!,
        codeSnippet: "  load();\n  render();",
        codeLanguage: "javascript",
      },
    ],
  };

  function posted() {
    return vi
      .mocked(fetch)
      .mock.calls.filter(([, init]) => init?.method === "POST")
      .map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>);
  }

  async function openForm() {
    renderWithQuery(
      <HelpRequestDetailClient requestId={requestId} initialDetail={initialDetail} />,
    );
    const form = await screen.findByTestId("response-form");
    fireEvent.change(document.getElementById("response-body")!, {
      target: { value: "Try this" },
    });
    return form;
  }

  async function editCode() {
    renderWithQuery(
      <HelpRequestDetailClient requestId={requestId} initialDetail={withCode} />,
    );
    fireEvent.click(await screen.findByTestId("response-edit-button"));
  }

  it("sends a plain reply without code fields", async () => {
    await openForm();
    fireEvent.click(screen.getByRole("button", { name: "Publier la réponse" }));
    await waitFor(() => expect(posted()).toEqual([{ body: "Try this" }]));
  });

  it("sends the code with its first indentation, then closes the fields", async () => {
    await openForm();
    fireEvent.click(screen.getByRole("button", { name: "Ajouter du code" }));
    const code = document.getElementById("response-body-code") as HTMLTextAreaElement;
    // The button is gone: the keyboard goes on in the field.
    expect(document.activeElement).toBe(code);
    fireEvent.change(code, { target: { value: "\n  load();\n  render();\n\n" } });
    fireEvent.change(document.getElementById("response-body-language")!, {
      target: { value: "javascript" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Publier la réponse" }));
    await waitFor(() =>
      expect(posted()).toEqual([
        {
          body: "Try this",
          codeSnippet: "  load();\n  render();",
          codeLanguage: "javascript",
        },
      ]),
    );
    await waitFor(() => expect(screen.queryByTestId("response-code-fields")).toBeNull());
  });

  it("drops the code that was taken off before sending", async () => {
    await openForm();
    fireEvent.click(screen.getByRole("button", { name: "Ajouter du code" }));
    fireEvent.change(document.getElementById("response-body-code")!, {
      target: { value: "load();" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Retirer le code" }));
    expect(document.activeElement?.textContent).toBe("Ajouter du code");
    fireEvent.click(screen.getByRole("button", { name: "Publier la réponse" }));
    await waitFor(() => expect(posted()).toEqual([{ body: "Try this" }]));
  });

  it("leaves the code alone when only the text is edited", async () => {
    await editCode();
    fireEvent.change(screen.getByTestId("response-edit-textarea"), {
      target: { value: "Clearer" },
    });
    fireEvent.click(screen.getByTestId("response-save-button"));
    await waitFor(() =>
      expect(updateResponse).toHaveBeenCalledWith(requestId, "resp-1", { body: "Clearer" }),
    );
  });

  it("changes the code of a reply", async () => {
    await editCode();
    const code = document.getElementById("response-edit-resp-1-code") as HTMLTextAreaElement;
    expect(code.value).toBe("  load();\n  render();");
    fireEvent.change(code, { target: { value: "load();" } });
    fireEvent.click(screen.getByTestId("response-save-button"));
    await waitFor(() =>
      expect(updateResponse).toHaveBeenCalledWith(requestId, "resp-1", {
        body: "First reply",
        codeSnippet: "load();",
        codeLanguage: "javascript",
      }),
    );
  });

  it("takes the code off a reply", async () => {
    await editCode();
    fireEvent.click(screen.getByRole("button", { name: "Retirer le code" }));
    fireEvent.click(screen.getByTestId("response-save-button"));
    await waitFor(() =>
      expect(updateResponse).toHaveBeenCalledWith(requestId, "resp-1", {
        body: "First reply",
        codeSnippet: null,
      }),
    );
  });
});

describe("HelpRequestDetailClient response content", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows the date of each reply, and the code sent with it", async () => {
    mockAuthMe(authorId);
    renderWithQuery(
      <HelpRequestDetailClient
        requestId={requestId}
        initialDetail={{
          ...initialDetail,
          responses: [
            initialDetail.responses[0]!,
            {
              ...initialDetail.responses[1]!,
              codeSnippet: "useCallback(load, []);",
              codeLanguage: "javascript",
            },
          ],
        }}
      />,
    );
    // The reader's own reply is drawn apart: both show when they were written.
    await screen.findByTestId("response-item-owned");
    const dates = screen.getAllByTestId("response-date");
    expect(dates.map((date) => date.getAttribute("datetime"))).toEqual([
      "2026-06-01T11:00:00.000Z",
      "2026-06-01T12:00:00.000Z",
    ]);
    expect(dates[0]!.textContent).toContain("1 juin 2026");

    const code = screen.getAllByTestId("response-code");
    expect(code).toHaveLength(1);
    expect(code[0]!.textContent).toContain("javascript");
    expect(code[0]!.textContent).toContain("useCallback(load, []);");
  });
});

describe("HelpRequestDetailClient response author", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("links a registered author to their profile, by name", async () => {
    mockAuthMe(null);
    renderWithQuery(
      <HelpRequestDetailClient
        requestId={requestId}
        initialDetail={{
          ...initialDetail,
          responses: [
            {
              id: "resp-3",
              helpRequestId: requestId,
              body: "Reply from a registered user",
              authorId: "3e08ba07-bc82-4d47-a3f8-bca99c378c80",
              authorProfileId: "3e08ba07-bc82-4d47-a3f8-bca99c378c80",
              authorDisplayName: "Ada Lovelace",
              createdAt: "2026-06-01T13:00:00.000Z",
            },
            {
              id: "resp-4",
              helpRequestId: requestId,
              body: "Reply from a legacy author",
              authorId: "legacy-author",
              createdAt: "2026-06-01T14:00:00.000Z",
            },
          ],
        }}
      />,
    );

    const link = await screen.findByRole("link", { name: "Ada Lovelace" });
    expect(link.getAttribute("href")).toBe(
      "/users/3e08ba07-bc82-4d47-a3f8-bca99c378c80",
    );
    expect(screen.queryByText("3e08ba07-bc82-4d47-a3f8-bca99c378c80")).toBeNull();
    expect(screen.getByText("legacy-author").closest("a")).toBeNull();
  });
});

describe("HelpRequestDetailClient +1 shortcut", () => {
  const askerId = "d70af2b9-f7c0-4c04-9aeb-3f8f5f70f578";
  const helperId = "93fe224f-b121-4d3e-8c9a-3755ff91e00c";
  const detail = {
    item: { ...initialItem, authorId: askerId, authorProfileId: askerId },
    responses: [
      {
        id: "resp-5",
        helpRequestId: requestId,
        body: "Helpful reply",
        authorId: helperId,
        authorProfileId: helperId,
        authorDisplayName: "Ada Lovelace",
        createdAt: "2026-06-01T13:00:00.000Z",
      },
      {
        id: "resp-6",
        helpRequestId: requestId,
        body: "Reply from a legacy author",
        authorId: "legacy-author",
        createdAt: "2026-06-01T14:00:00.000Z",
      },
    ],
  };

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("takes the request author to the +1 card of a registered replier", async () => {
    mockAuthMe(askerId);
    renderWithQuery(
      <HelpRequestDetailClient requestId={requestId} initialDetail={detail} />,
    );

    const links = await screen.findAllByRole("link", {
      name: "Donner un +1 à Ada Lovelace",
    });
    expect(links).toHaveLength(1);
    expect(links[0]!.getAttribute("href")).toBe(
      `/users/${helperId}#certifications`,
    );
    expect(screen.queryByText(/Donner un \+1 à legacy-author/)).toBeNull();
  });

  it("is hidden from members who did not write the request", async () => {
    mockAuthMe("someone-else");
    renderWithQuery(
      <HelpRequestDetailClient requestId={requestId} initialDetail={detail} />,
    );

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await screen.findByTestId("response-form");
    expect(screen.queryByText(/Donner un \+1/)).toBeNull();
  });
});
