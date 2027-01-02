import type { Mission, MissionAnswerTimes, MissionApplication } from "@allaboard/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";

import { MissionBoard } from "@/components/features/mission-board";
import { renderWithI18n } from "./i18n-test-utils";

const refresh = vi.fn();

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn() }),
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

// Its own tests are in push-web.test.ts: here it would ask the API whether push is on.
vi.mock("@/components/features/push-toggle", () => ({
  PushToggle: () => <button type="button">push</button>,
}));

const mission: Mission = {
  id: "m1",
  kind: "freelance",
  title: "Booking form",
  description: "An accessible booking form.",
  places: 2,
  acceptedCount: 1,
  applicationCount: 1,
  status: "open",
  applicationsOpen: true,
  skills: [],
  author: { id: "sofia", displayName: "Sofia" },
  createdAt: "2026-12-29T00:00:00.000Z",
  updatedAt: "2026-12-29T00:00:00.000Z",
};
const application: MissionApplication = {
  id: "a1",
  missionId: "m1",
  applicant: { id: "alice", displayName: "Alice" },
  message: "I build forms.",
  status: "accepted",
  createdAt: "2026-12-29T00:00:00.000Z",
};

/** The page puts no-break spaces where a line must not end. */
const plain = (element: Element | null) => element?.textContent?.replace(/\u00a0/g, " ");

function renderBoard(
  more: Partial<Mission> = {},
  applications = [application],
  answers?: MissionAnswerTimes,
) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return renderWithI18n(
    <QueryClientProvider client={queryClient}>
      <MissionBoard
        authored={[{ mission: { ...mission, ...more }, applications }]}
        answers={answers}
        applications={[]}
        canPost
      />
    </QueryClientProvider>,
  );
}

describe("MissionBoard, the applicant's side", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
    refresh.mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const renderMine = (mine: MissionApplication, more: Partial<Mission> = {}) =>
    renderWithI18n(
      <QueryClientProvider client={new QueryClient()}>
        <MissionBoard
          authored={[]}
          applications={[{ mission: { ...mission, ...more }, application: mine }]}
          canPost={false}
        />
      </QueryClientProvider>,
    );

  it("marks new answers as seen, once they are on screen", async () => {
    renderMine({ ...application, status: "rejected", unseen: true });
    expect(screen.getByText("Non retenue")).toBeTruthy();
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      "/api/me/mission-applications/seen",
    ]);
  });

  it("asks for nothing when there is no news", async () => {
    renderMine(application);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says that the mission is over, and what is still possible", () => {
    const note = () => plain(screen.queryByTestId("my-application-ended"));
    renderMine(application, { status: "cancelled" });
    expect(note()).toContain("La mission a été annulée. Si tu as déjà avancé");
    cleanup();
    renderMine(
      { ...application, deliverableUrl: "https://allaboard.fr/demo" },
      { status: "cancelled" },
    );
    expect(note()).toBe("La mission a été annulée. Sofia peut encore valider ton travail.");
    cleanup();
    renderMine({ ...application, status: "pending" }, { status: "cancelled" });
    expect(note()).toBe("La mission a été annulée.");
    cleanup();
    renderMine(application, { status: "completed" });
    expect(note()).toBe("La mission est terminée. Sofia peut encore valider ton travail.");
    cleanup();
    // Running, or already answered: nothing to add.
    renderMine(application);
    expect(note()).toBeUndefined();
    cleanup();
    renderMine({ ...application, status: "rejected" }, { status: "cancelled" });
    expect(note()).toBeUndefined();
    cleanup();
    renderMine(
      { ...application, validation: { id: "v1", createdAt: "2026-12-30T00:00:00.000Z" } },
      { status: "completed" },
    );
    expect(note()).toBeUndefined();
  });

  it("asks before leaving a mission, and offers to write only once accepted", async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    renderMine(application);
    expect(screen.getByRole("button", { name: "Écrire à Sofia" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Quitter la mission" }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Quitter la mission" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/missions/m1/applications/mine");
    cleanup();

    confirm.mockClear();
    renderMine({ ...application, status: "pending" });
    expect(screen.queryByRole("button", { name: "Écrire à Sofia" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retirer ma candidature" }));
    expect(confirm).not.toHaveBeenCalled();
  });
});

describe("MissionBoard, the author's side", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset().mockResolvedValue(Response.json({ item: mission }));
    refresh.mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const sent = () => JSON.parse(fetchMock.mock.calls[0]![1].body as string);

  it("keeps its order while the page is open", () => {
    const entry = (id: string, title: string) => ({
      mission: { ...mission, id, title },
      applications: [],
    });
    const [first, second, posted] = [entry("a", "First"), entry("b", "Second"), entry("c", "New")];
    const board = (authored: (typeof first)[]) => (
      <QueryClientProvider client={new QueryClient()}>
        <MissionBoard authored={authored} applications={[]} canPost />
      </QueryClientProvider>
    );
    const titles = () =>
      screen.getAllByTestId("mission-board-card").map((card) => card.querySelector("a")!.textContent);
    const { rerender, unmount } = renderWithI18n(board([first!, second!]));
    expect(titles()).toEqual(["First", "Second"]);
    // Answered: the API now sends it last.
    rerender(board([posted!, second!, first!]));
    expect(titles()).toEqual(["New", "First", "Second"]);
    unmount();
    renderWithI18n(board([second!, first!]));
    expect(titles()).toEqual(["Second", "First"]);
  });

  it("starts a mission once someone is accepted", async () => {
    renderBoard({ acceptedCount: 0 }, []);
    expect(screen.queryByTestId("mission-start")).toBeNull();
    cleanup();
    renderBoard();
    fireEvent.click(screen.getByTestId("mission-start"));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(sent()).toEqual({ status: "in_progress" });
  });

  it("opens the applications of a started mission again", async () => {
    renderBoard({ status: "in_progress", applicationsOpen: false });
    expect(screen.queryByTestId("mission-start")).toBeNull();
    fireEvent.click(screen.getByTestId("mission-reopen"));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(sent()).toEqual({ status: "open" });
  });

  it("says what to do once the end date has passed", () => {
    renderBoard({ applicationsOpen: false, applicationsClosedReason: "ended" });
    expect(screen.getByTestId("mission-ended-note")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Valider le travail" })).toBeTruthy();
  });

  it("says what to do once the last day to apply has passed", () => {
    renderBoard({ applicationsOpen: false, applicationsClosedReason: "deadline" }, [
      { ...application, status: "pending" },
    ]);
    expect(screen.getByTestId("mission-deadline-note").textContent).toContain(
      "Choisis tes participants",
    );
    // The author still chooses among the people who applied in time.
    expect(screen.getByRole("button", { name: "Accepter" })).toBeTruthy();
  });

  describe("when every place is taken", () => {
    const waiting: MissionApplication = {
      ...application,
      id: "a2",
      applicant: { id: "bob", displayName: "Bob" },
      status: "pending",
    };
    const note = () => screen.queryByTestId("mission-full-note");
    const accept = () => screen.queryAllByRole("button", { name: "Accepter" });

    it.each(["pending", "rejected"] as const)(
      "says how to accept someone %s, instead of a button that would be refused",
      (status) => {
        renderBoard({ places: 1 }, [application, { ...waiting, status }]);
        expect(accept()).toHaveLength(0);
        expect(plain(note())).toBe(
          "Toutes les places sont prises. Pour accepter quelqu’un d’autre, ajoute une place.",
        );
        expect(screen.getByRole("link", { name: "ajoute une place" }).getAttribute("href")).toBe(
          "/missions/m1/edit",
        );
        // The author can still answer, and talk to them.
        if (status === "pending") {
          expect(screen.getAllByRole("button", { name: "Ne pas retenir" })).toHaveLength(2);
        }
        expect(screen.getByRole("button", { name: "Écrire à Bob" })).toBeTruthy();
      },
    );

    it("says it once, whatever the number of applicants", () => {
      renderBoard({ places: 1 }, [application, waiting, { ...waiting, id: "a3" }]);
      expect(screen.getAllByTestId("mission-full-note")).toHaveLength(1);
    });

    it("offers to accept again as soon as there is a place", () => {
      renderBoard({ places: 2 }, [application, waiting]);
      expect(accept()).toHaveLength(1);
      expect(note()).toBeNull();
    });

    it("stays quiet when nobody is left to accept, or when the mission is over", () => {
      renderBoard({ places: 1 });
      expect(note()).toBeNull();
      cleanup();
      renderBoard({ places: 1, status: "completed" }, [application, waiting]);
      expect(note()).toBeNull();
      expect(accept()).toHaveLength(0);
    });

    it("does not ask to choose participants once they are chosen", () => {
      renderBoard({ places: 1, applicationsClosedReason: "deadline" }, [application, waiting]);
      expect(screen.queryByTestId("mission-deadline-note")).toBeNull();
      expect(note()).toBeTruthy();
    });
  });

  it("suspends decisions on a hidden mission", () => {
    renderBoard({ hidden: true, applicationsOpen: false }, [
      application,
      { ...application, id: "a2", status: "pending" },
    ]);
    expect(screen.getByText("Masquée par la modération")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Accepter" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Valider le travail" })).toBeNull();
  });

  describe("before a mission ends", () => {
    const person = (id: string, more: Partial<MissionApplication> = {}): MissionApplication => ({
      ...application,
      id,
      applicant: { id, displayName: id },
      ...more,
    });
    const validation = { id: "v1", createdAt: "2026-12-30T00:00:00.000Z" };
    const dialog = () => screen.getByTestId("mission-end-dialog");
    const confirm = () => fireEvent.click(screen.getByTestId("mission-end-confirm"));

    it("counts who will be told, and does nothing until the answer", async () => {
      renderBoard({}, [
        person("Alice", { deliverableUrl: "https://allaboard.fr/demo" }),
        person("Marc", { status: "pending" }),
        person("Lina", { status: "rejected" }),
        person("Omar", { validation }),
        person("Zoé", { status: "withdrawn", leftAt: "2027-01-03T10:00:00.000Z" }),
      ]);
      fireEvent.click(screen.getByTestId("mission-cancel"));
      expect(dialog().textContent).toContain("2 personnes seront prévenues.");
      expect(dialog().textContent).toContain("valider le travail déjà rendu");
      // Enter keeps the mission.
      expect(document.activeElement?.textContent).toBe("Garder la mission");
      fireEvent.click(screen.getByRole("button", { name: "Garder la mission" }));
      expect(screen.queryByTestId("mission-end-dialog")).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();

      fireEvent.click(screen.getByTestId("mission-cancel"));
      confirm();
      await waitFor(() => expect(refresh).toHaveBeenCalled());
      expect(sent()).toEqual({ status: "cancelled" });
      expect(screen.queryByTestId("mission-end-dialog")).toBeNull();
    });

    it("names whose work is not validated when completing", async () => {
      renderBoard({}, ["Alice", "Marc", "Lina", "Omar"].map((name) => person(name)));
      fireEvent.click(screen.getByTestId("mission-complete"));
      expect(dialog().textContent).toContain("4 personnes seront prévenues.");
      expect(dialog().textContent).toContain(
        "Travail pas encore validé : Alice, Marc et 2 autres personnes.",
      );
      confirm();
      await waitFor(() => expect(refresh).toHaveBeenCalled());
      expect(sent()).toEqual({ status: "completed" });
    });

    it("does not announce anything when everyone has an answer, or when it is hidden", () => {
      renderBoard({}, [person("Omar", { validation })]);
      fireEvent.click(screen.getByTestId("mission-complete"));
      expect(dialog().textContent).toContain("Personne ne sera prévenu.");
      expect(dialog().textContent).not.toContain("pas encore validé");
      cleanup();
      renderBoard({ hidden: true }, [person("Alice")]);
      fireEvent.click(screen.getByTestId("mission-cancel"));
      expect(dialog().textContent).toContain("Personne ne sera prévenu.");
    });

    it("cannot delete a mission with a participant", () => {
      renderBoard();
      expect(screen.queryByTestId("mission-delete")).toBeNull();
      expect(screen.getByTestId("mission-cancel")).toBeTruthy();
    });

    it("offers to cancel instead when deleting would erase applications", async () => {
      renderBoard({ acceptedCount: 0 }, [person("Marc", { status: "pending" })]);
      fireEvent.click(screen.getByTestId("mission-delete"));
      expect(dialog().textContent).toContain("sans qu’elle soit prévenue");
      fireEvent.click(screen.getByTestId("mission-cancel-instead"));
      await waitFor(() => expect(refresh).toHaveBeenCalled());
      expect(sent()).toEqual({ status: "cancelled" });
      cleanup();

      fetchMock.mockClear();
      renderBoard({ acceptedCount: 0 }, []);
      fireEvent.click(screen.getByTestId("mission-delete"));
      expect(screen.queryByTestId("mission-cancel-instead")).toBeNull();
      confirm();
      await waitFor(() => expect(fetchMock).toHaveBeenCalled());
      expect(fetchMock.mock.calls[0]![1].method).toBe("DELETE");
    });

    it("keeps the question open when the API refuses", async () => {
      fetchMock.mockResolvedValue(
        Response.json({ error: "mission_has_participants" }, { status: 409 }),
      );
      renderBoard({ acceptedCount: 0 }, []);
      fireEvent.click(screen.getByTestId("mission-delete"));
      confirm();
      expect((await screen.findByRole("alert")).textContent).toContain(
        "Quelqu’un participe à cette mission",
      );
      expect(dialog()).toBeTruthy();
      expect(refresh).not.toHaveBeenCalled();
    });
  });

  describe("answering everyone left (slice 10)", () => {
    const waiting = (id: string): MissionApplication => ({
      ...application,
      id,
      applicant: { id, displayName: id },
      status: "pending",
    });
    const requests = () =>
      fetchMock.mock.calls.map(([url, init]) => `${init.method} ${url} ${init.body ?? ""}`.trim());
    beforeEach(() => {
      fetchMock.mockImplementation(async () => Response.json({ declined: 2, item: mission }));
    });

    it("asks first, then tells them all at once", async () => {
      renderBoard({}, [application, waiting("Marc"), waiting("Lina")]);
      const button = screen.getByTestId("mission-decline-others");
      expect(button.textContent).toBe("Ne pas retenir les 2 autres");
      fireEvent.click(button);
      const text = screen.getByTestId("mission-end-dialog").textContent!;
      expect(text).toContain("2 personnes liront que leur candidature n’est pas retenue.");
      expect(text).toContain("accepter l’une d’elles ensuite");
      expect(text).not.toContain("rouvrir");
      expect(document.activeElement?.textContent).toBe("Pas encore");
      expect(fetchMock).not.toHaveBeenCalled();
      fireEvent.click(screen.getByTestId("mission-end-confirm"));
      await waitFor(() => expect(refresh).toHaveBeenCalled());
      expect(requests()).toEqual(["POST /api/missions/m1/applications/decline-pending {}"]);
    });

    it("is offered once someone is chosen, or once the mission is over", () => {
      const offered = (more: Partial<Mission>, applications: MissionApplication[]) => {
        renderBoard(more, applications);
        const found = screen.queryByTestId("mission-decline-others") !== null;
        cleanup();
        return found;
      };
      const two = [waiting("Marc"), waiting("Lina")];
      expect(offered({ acceptedCount: 0 }, two)).toBe(false);
      expect(offered({ acceptedCount: 1 }, two)).toBe(true);
      expect(offered({ acceptedCount: 0, status: "completed" }, two)).toBe(true);
      expect(offered({ acceptedCount: 1, status: "cancelled" }, two)).toBe(false);
      expect(offered({ acceptedCount: 1, hidden: true }, two)).toBe(false);
      // One person: their own button does it.
      expect(offered({ acceptedCount: 1 }, two.slice(1))).toBe(false);
    });

    it("answers before completing, unless the author says otherwise", async () => {
      renderBoard({}, [application, waiting("Marc")]);
      fireEvent.click(screen.getByTestId("mission-complete"));
      expect(screen.getByTestId<HTMLInputElement>("mission-decline-waiting").checked).toBe(true);
      fireEvent.click(screen.getByTestId("mission-end-confirm"));
      await waitFor(() => expect(refresh).toHaveBeenCalled());
      expect(requests()).toEqual([
        "POST /api/missions/m1/applications/decline-pending {}",
        'PATCH /api/missions/m1 {"status":"completed"}',
      ]);
      cleanup();

      fetchMock.mockClear();
      refresh.mockReset();
      renderBoard({}, [application, waiting("Marc")]);
      fireEvent.click(screen.getByTestId("mission-complete"));
      fireEvent.click(screen.getByTestId("mission-decline-waiting"));
      fireEvent.click(screen.getByTestId("mission-end-confirm"));
      await waitFor(() => expect(refresh).toHaveBeenCalled());
      expect(requests()).toEqual(['PATCH /api/missions/m1 {"status":"completed"}']);
      cleanup();

      // Nobody waits, or the mission is cancelled: nothing to choose.
      renderBoard({}, [application]);
      fireEvent.click(screen.getByTestId("mission-complete"));
      expect(screen.queryByTestId("mission-decline-waiting")).toBeNull();
      cleanup();
      renderBoard({}, [application, waiting("Marc")]);
      fireEvent.click(screen.getByTestId("mission-cancel"));
      expect(screen.queryByTestId("mission-decline-waiting")).toBeNull();
    });
  });

  it("tells the author what applicants read, or what is missing (slice 10)", () => {
    const note = (answers?: MissionAnswerTimes) => {
      renderBoard({}, [], answers);
      const text = plain(screen.queryByTestId("mission-answer-times"));
      cleanup();
      return text;
    };
    expect(note()).toBeUndefined();
    expect(note({ received: 0, answered: 0, shown: false })).toBeUndefined();
    expect(note({ received: 8, answered: 8, days: 2, shown: true })).toContain(
      "« Répond en général sous 2 jours »",
    );
    expect(note({ received: 3, answered: 1, days: 1, shown: false, toAnswer: 2 })).toBe(
      "Ton délai de réponse s’affichera à partir de 5 candidatures traitées. Tu en es à 3.",
    );
    expect(note({ received: 10, answered: 6, days: 2, shown: false, toAnswer: 2 })).toBe(
      "Sur 12 mois, 6 candidats sur 10 ont eu une réponse. Réponds à 2 autres pour que ton délai de réponse puisse s’afficher sur tes missions.",
    );
    expect(note({ received: 5, answered: 0, shown: false, toAnswer: 4 })).toContain(
      "aucun candidat sur 5 n’a eu une réponse",
    );
    expect(note({ received: 9, answered: 9, days: 20, shown: false })).toContain("20 jours");
  });

  it("keeps the line of a participant who left, and writes to anyone", async () => {
    fetchMock.mockResolvedValue(Response.json({ item: { id: "c1" } }));
    renderBoard({ acceptedCount: 0 }, [
      { ...application, status: "withdrawn", leftAt: "2027-01-03T10:00:00.000Z" },
    ]);
    expect(plain(screen.getByTestId("mission-applicant-left"))).toBe(
      "Alice a quitté la mission le 3 janv. 2027.",
    );
    expect(screen.queryByRole("button", { name: "Accepter" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Écrire à Alice" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(sent()).toMatchObject({ recipientId: "alice" });
  });

  it("closes the applications left waiting on a mission that is over", () => {
    renderBoard({ status: "completed", applicationsOpen: false }, [
      { ...application, status: "pending" },
    ]);
    expect(screen.getByText("Mission close")).toBeTruthy();
  });
});
