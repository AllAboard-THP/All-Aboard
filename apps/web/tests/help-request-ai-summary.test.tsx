import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HelpRequestAiSummary } from "@/components/features/help-request-ai-summary";
import { renderWithI18n } from "./i18n-test-utils";

let aiSummary: string | undefined;
const fetchMock = vi.fn(async () => Response.json({ item: { id: "req-1", aiSummary } }));

beforeEach(() => {
  aiSummary = undefined;
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderSummary(status: string, initialAiSummary?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = (nextStatus: string) => (
    <QueryClientProvider client={client}>
      <HelpRequestAiSummary
        requestId="req-1"
        status={nextStatus}
        initialAiSummary={initialAiSummary}
      />
    </QueryClientProvider>
  );
  const view = renderWithI18n(ui(status));
  return { resolve: () => view.rerender(ui("resolved")) };
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe("HelpRequestAiSummary", () => {
  it("shows a stored summary without calling it AI", () => {
    renderSummary("resolved", "Problème : bug. Dernière réponse : Alice : corrigé.");
    expect(screen.getByText("Résumé automatique")).toBeTruthy();
    expect(screen.getByTestId("help-request-ai-summary").textContent).not.toContain("IA");
  });

  it("announces nothing on an older request without a summary", async () => {
    renderSummary("resolved");
    await wait(10_000);
    expect(screen.queryByTestId("help-request-ai-summary-pending")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("waits for the summary right after the request is resolved", async () => {
    const { resolve } = renderSummary("open");
    resolve();
    await wait(100);
    expect(screen.getByTestId("help-request-ai-summary-pending")).toBeTruthy();
    aiSummary = "Problème : bug.";
    await wait(3_100);
    expect(screen.getByTestId("help-request-ai-summary").textContent).toContain("Problème");
  });

  it("stops waiting when no summary comes", async () => {
    const { resolve } = renderSummary("open");
    resolve();
    await wait(31_000);
    expect(screen.queryByTestId("help-request-ai-summary-pending")).toBeNull();
    const calls = fetchMock.mock.calls.length;
    await wait(30_000);
    expect(fetchMock.mock.calls.length).toBe(calls);
  });
});
