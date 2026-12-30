/** Missions, slice 9 (Docs/product/missions.md): the practical details in the form. */
import type { Mission } from "@allaboard/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MissionForm } from "@/components/features/mission-form";
import { renderWithI18n } from "./i18n-test-utils";

const push = vi.fn();
vi.mock("@/i18n/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

const mission: Mission = {
  id: "m1",
  kind: "freelance",
  title: "Booking form",
  description: "An accessible booking form.",
  places: 1,
  acceptedCount: 0,
  status: "open",
  applicationsOpen: true,
  skills: [],
  author: { id: "sofia", displayName: "Sofia" },
  createdAt: "2026-12-30T00:00:00.000Z",
  updatedAt: "2026-12-30T00:00:00.000Z",
};

const fetchMock = vi.fn();
const show = (initial?: Mission) =>
  renderWithI18n(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}
    >
      <MissionForm skills={[]} initial={initial} />
    </QueryClientProvider>,
  );
const field = (label: string | RegExp) => screen.getByLabelText<HTMLInputElement>(label);
const fill = (label: string | RegExp, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const submit = () => fireEvent.submit(screen.getByTestId("mission-form"));
const refusal = () => screen.getByTestId("mission-form-error").textContent;
const sent = () => JSON.parse(fetchMock.mock.calls[0]![1].body as string);

function start() {
  show();
  fill("Titre", "Booking form");
  fill("Description", "An accessible booking form.");
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-10T12:00:00Z") });
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset().mockImplementation(async () => Response.json({ item: mission }));
  push.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("where the work happens", () => {
  it("is asked before publishing, and nothing is chosen at first", async () => {
    start();
    expect(field("Lieu de travail").value).toBe("");
    submit();
    expect(refusal()).toBe("Indique où se passe la mission.");
    expect(fetchMock).not.toHaveBeenCalled();
    fill("Lieu de travail", "remote");
    expect(screen.queryByLabelText("Ville")).toBeNull();
    submit();
    await waitFor(() => expect(push).toHaveBeenCalledWith("/missions/m1"));
    expect(sent()).toMatchObject({
      workMode: "remote",
      city: null,
      workload: null,
      applyBy: null,
    });
  });

  it("asks for the city when there is a place to go to", async () => {
    start();
    fill("Lieu de travail", "hybrid");
    submit();
    expect(refusal()).toBe("Indique la ville où se passe la mission.");
    fill("Ville", " Lyon ");
    fill(/^Temps demandé/, "2 jours par semaine");
    fill(/^Candidatures jusqu’au/, "2027-01-20");
    submit();
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(sent()).toMatchObject({
      workMode: "hybrid",
      city: "Lyon",
      workload: "2 jours par semaine",
      applyBy: "2027-01-20T00:00:00.000Z",
    });
  });

  it("does not send a city typed before choosing remote", async () => {
    start();
    fill("Lieu de travail", "on_site");
    fill("Ville", "Lyon");
    fill("Lieu de travail", "remote");
    submit();
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(sent().city).toBeNull();
  });

  it("is asked when an older mission is edited, and filled in on a newer one", () => {
    show(mission);
    submit();
    expect(refusal()).toBe("Indique où se passe la mission.");
    cleanup();
    show({
      ...mission,
      workMode: "on_site",
      city: "Lyon",
      workload: "Un week-end",
      applyBy: "2027-01-20T00:00:00.000Z",
    });
    expect([
      field("Lieu de travail").value,
      field("Ville").value,
      field(/^Temps demandé/).value,
      field(/^Candidatures jusqu’au/).value,
    ]).toEqual(["on_site", "Lyon", "Un week-end", "2027-01-20"]);
  });
});

describe("the last day to apply", () => {
  it("is not after the end of the mission", async () => {
    start();
    fill("Lieu de travail", "remote");
    fill(/^Fin/, "2027-01-20");
    fill(/^Candidatures jusqu’au/, "2027-01-21");
    submit();
    expect(refusal()).toContain("ne peut pas dépasser la fin de la mission");
    fill(/^Candidatures jusqu’au/, "2027-01-20");
    submit();
    await waitFor(() => expect(push).toHaveBeenCalled());
  });

  it("is not in the past for a new mission, today included", async () => {
    start();
    fill("Lieu de travail", "remote");
    fill(/^Candidatures jusqu’au/, "2027-01-09");
    submit();
    expect(refusal()).toBe("La date limite de candidature est déjà passée.");
    fill(/^Candidatures jusqu’au/, "2027-01-10");
    submit();
    await waitFor(() => expect(push).toHaveBeenCalled());
    cleanup();

    // Editing: the date may have passed since.
    push.mockReset();
    show({ ...mission, workMode: "remote", applyBy: "2027-01-05T00:00:00.000Z" });
    submit();
    await waitFor(() => expect(push).toHaveBeenCalled());
  });

  it("translates what only the API can tell", async () => {
    fetchMock.mockImplementation(async () =>
      Response.json({ error: "deadline_after_end" }, { status: 400 }),
    );
    start();
    fill("Lieu de travail", "remote");
    submit();
    await waitFor(() => expect(refusal()).toContain("ne peut pas dépasser la fin"));
  });
});
