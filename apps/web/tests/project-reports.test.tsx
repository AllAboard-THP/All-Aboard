import type { Project } from "@allaboard/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AdminProjectReportActions } from "@/components/features/admin-project-report-actions";
import { ProjectForm } from "@/components/features/project-form";
import { ProjectReportDialog } from "@/components/features/project-report-dialog";
import {
  parseAdminDashboardResponse,
  parseAdminProjectReportsResponse,
} from "@/lib/api-server";
import { demoHost } from "@/lib/demo-link";
import { ApiRequestError } from "@/lib/map-api-error";
import { renderWithI18n } from "./i18n-test-utils";

const reportProject = vi.fn();
const updateAdminProjectReport = vi.fn();
const updateProject = vi.fn();
const push = vi.fn();
const refresh = vi.fn();

vi.mock("@/lib/project-client", () => ({
  reportProject: (...args: unknown[]) => reportProject(...args),
  updateAdminProjectReport: (...args: unknown[]) => updateAdminProjectReport(...args),
  updateProject: (...args: unknown[]) => updateProject(...args),
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => ({ push, refresh }),
}));

function show(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  renderWithI18n(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>, {
    locale: "en",
  });
}

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  for (const fn of [reportProject, updateAdminProjectReport, updateProject, push, refresh]) {
    fn.mockReset();
  }
  reportProject.mockResolvedValue(undefined);
  updateAdminProjectReport.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ProjectReportDialog", () => {
  it("needs a reason, sends it with the details, then says it is sent", async () => {
    show(<ProjectReportDialog projectId="p-1" />);
    click("Report this project");
    const submit = screen.getByRole("button", { name: "Send report" });
    expect(submit).toHaveProperty("disabled", true);

    fireEvent.click(screen.getByLabelText("This is not their work"));
    fireEvent.change(screen.getByLabelText("Details (optional)"), {
      target: { value: "  Copied from my repository. " },
    });
    fireEvent.click(submit);
    await screen.findByText("Report sent");
    expect(reportProject).toHaveBeenCalledWith("p-1", {
      reason: "not_theirs",
      details: "Copied from my repository.",
    });

    // Opened again, it starts over.
    click("Close");
    click("Report this project");
    expect(screen.getByLabelText("This is not their work")).toHaveProperty("checked", false);
  });

  it.each([
    [409, "already_reported", /already reported this project/],
    [429, "rate_limited", /10 reports in 24 hours/],
    [403, "own_project", /a project you are part of/],
  ])("explains a %i %s refusal", async (status, code, text) => {
    reportProject.mockRejectedValue(new ApiRequestError(status, code));
    show(<ProjectReportDialog projectId="p-1" />);
    click("Report this project");
    fireEvent.click(screen.getByLabelText("Spam or advertising"));
    click("Send report");
    expect((await screen.findByRole("alert")).textContent).toMatch(text);
  });
});

describe("AdminProjectReportActions", () => {
  it("dismisses, and deletes the project only once confirmed", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    show(<AdminProjectReportActions reportId="r-1" status="open" projectDeleted={false} />);
    click("Delete the project");
    expect(updateAdminProjectReport).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    click("Delete the project");
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(updateAdminProjectReport).toHaveBeenLastCalledWith("r-1", {
      status: "resolved",
      deleteProject: true,
    });
    click("Dismiss");
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
    expect(updateAdminProjectReport).toHaveBeenLastCalledWith("r-1", { status: "dismissed" });
  });

  it("reopens a closed report, unless its project is gone", async () => {
    updateAdminProjectReport.mockRejectedValue(new ApiRequestError(409, "already_reported"));
    show(<AdminProjectReportActions reportId="r-1" status="dismissed" projectDeleted={false} />);
    click("Reopen");
    expect((await screen.findByRole("alert")).textContent).toMatch(/sent a new report/);
    cleanup();
    show(<AdminProjectReportActions reportId="r-1" status="resolved" projectDeleted />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("demo link in the project form", () => {
  const initial = {
    id: "p-1",
    title: "Bike map",
    summary: "A map of bike lanes.",
    demoUrl: "https://bike-map.example.org/",
    skills: [],
  } as unknown as Project;
  const save = (demoUrl: string) => {
    fireEvent.change(screen.getByLabelText("Live demo (optional)"), { target: { value: demoUrl } });
    fireEvent.submit(screen.getByTestId("project-form"));
  };

  it("starts from the saved address, and clears it", async () => {
    updateProject.mockResolvedValue({ item: { id: "p-1" } });
    show(<ProjectForm skills={[]} initial={initial} />);
    expect(screen.getByLabelText("Live demo (optional)")).toHaveProperty("value", initial.demoUrl);
    save(" ");
    await waitFor(() => expect(push).toHaveBeenCalledWith("/projects/p-1"));
    expect(updateProject.mock.calls[0]![1]).toMatchObject({ demoUrl: null });
  });

  it("refuses http here, and shows why the API refused another address", async () => {
    updateProject.mockRejectedValue(new ApiRequestError(400, "invalid_demo_url"));
    show(<ProjectForm skills={[]} initial={initial} />);
    save("http://bike-map.example.org");
    expect(screen.getByTestId("project-form-error").textContent).toMatch(/start with https/);
    expect(updateProject).not.toHaveBeenCalled();
    save("https://localhost");
    await waitFor(() =>
      expect(screen.getByTestId("project-form-error").textContent).toMatch(/a public site/),
    );
  });

  it("names the site with its port, and in punycode", () => {
    expect(demoHost("https://bike-map.example.org:8443/a?b#c")).toBe("bike-map.example.org:8443");
    expect(demoHost("https://xn--exmple-4nf.org/")).toBe("xn--exmple-4nf.org");
  });
});

describe("admin responses", () => {
  const person = { id: "u-1", displayName: "Alice", email: "alice@test.local" };
  const report = {
    id: "r-1",
    reason: "spam",
    status: "open",
    createdAt: "2026-12-25T10:00:00.000Z",
    reporter: person,
    project: { id: "p-1", title: "Bike map", owner: person, deleted: false },
    reported: { title: "Bike map", summary: "A map of bike lanes." },
  };

  it("reads project reports and refuses another shape", () => {
    expect(parseAdminProjectReportsResponse({ items: [report] }).items).toEqual([report]);
    for (const bad of [null, {}, { items: [{ ...report, project: null }] }]) {
      expect(() => parseAdminProjectReportsResponse(bad)).toThrow(/Invalid project reports/);
    }
  });

  it("reads the dashboard of an API that does not count reports yet", () => {
    const stats = {
      totalUsers: 1,
      totalHelpRequests: 1,
      flaggedCount: 0,
      pendingSubjectRequests: 0,
      pendingResources: 0,
    };
    const read = (value: object) =>
      parseAdminDashboardResponse({ stats: value, recentHelpRequests: [] }).stats.openProjectReports;
    expect(read(stats)).toBe(0);
    expect(read({ ...stats, openProjectReports: 3 })).toBe(3);
  });
});
