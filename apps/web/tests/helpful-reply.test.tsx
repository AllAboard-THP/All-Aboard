import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HelpRequestDetailResponse, Response as HelpResponse } from "@allaboard/types";

import { HelpRequestDetailClient } from "@/components/features/help-request-detail-client";
import { HelpRequestOwnerActions } from "@/components/features/help-request-owner-actions";
import { renderWithI18n } from "./i18n-test-utils";

const refresh = vi.fn();

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ push: vi.fn(), refresh }),
}));
vi.mock("@/components/features/helper-connection", () => ({ HelperConnection: () => null }));
vi.mock("@/components/features/reply-notifications", () => ({ ReplyNotifications: () => null }));
vi.mock("@/components/features/member-signing-prompt", () => ({
  MemberSigningPrompt: () => <p>signing prompt</p>,
}));

const BOB = "00000000-0000-4000-8000-00000000000b";
const ALICE = "00000000-0000-4000-8000-00000000000a";
const CAROL = "00000000-0000-4000-8000-00000000000c";
const names = { [BOB]: "Bob Dev", [ALICE]: "Alice Mentor", [CAROL]: "Carol" };

/** What the server holds; the fetch below reads and changes it. */
let viewer: string | null;
let helpful: string | null;
let status: "open" | "resolved";
let attested: string[];
let calls: { method: string; url: string; body?: unknown }[];
let refuse: boolean;

const reply = (id: string, authorId: string): HelpResponse => ({
  id,
  helpRequestId: "req-1",
  body: `Reply ${id}`,
  authorId,
  authorProfileId: authorId,
  authorDisplayName: names[authorId],
  createdAt: "2026-12-30T10:00:00.000Z",
  ...(helpful === id ? { helpful: true } : {}),
});
const detail = (): HelpRequestDetailResponse => ({
  item: {
    id: "req-1",
    title: "Endless useEffect",
    authorId: BOB,
    authorProfileId: BOB,
    authorDisplayName: "Bob Dev",
    createdAt: "2026-12-30T09:00:00.000Z",
    tags: ["react"],
    ...(status === "resolved" ? { status } : {}),
  },
  responses: [reply("r1", CAROL), reply("r2", ALICE), reply("r3", BOB)],
});

beforeEach(() => {
  refresh.mockReset();
  viewer = BOB;
  helpful = null;
  status = "open";
  attested = [];
  calls = [];
  refuse = false;
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, string>) : undefined;
      if (method !== "GET") calls.push({ method, url, ...(body ? { body } : {}) });
      if (url === "/api/auth/me") {
        return viewer ? Response.json({ userId: viewer, role: "student" }) : new Response(null, { status: 401 });
      }
      if (url === "/api/skills") {
        return Response.json({
          items: [
            { id: "s-ruby", slug: "ruby", label: "Ruby" },
            { id: "s-react", slug: "react", label: "React" },
          ],
        });
      }
      if (url.endsWith("/certifications/eligibility")) {
        return Response.json({ eligible: true, attestedSkillIds: attested });
      }
      if (url.endsWith("/certifications") && method === "POST") {
        attested = [...attested, body!.skillId!];
        return Response.json({ item: { id: "c-1" } }, { status: 201 });
      }
      if (url.endsWith("/helpful-response")) {
        if (refuse) return Response.json({ error: "response_not_found" }, { status: 404 });
        helpful = method === "PUT" ? body!.responseId! : null;
        if (method === "PUT") status = "resolved";
        return method === "PUT" ? Response.json({ item: detail().item }) : new Response(null, { status: 204 });
      }
      if (method === "PATCH") {
        status = body!.status as "open" | "resolved";
        if (status === "open") helpful = null;
        return Response.json({ item: detail().item });
      }
      return Response.json(detail());
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function show(ui: React.ReactElement = <HelpRequestDetailClient requestId="req-1" initialDetail={detail()} />) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderWithI18n(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}
const order = () =>
  screen.getAllByTestId("response-item").map((item) => /Reply (r\d)/.exec(item.textContent!)![1]);
const item = (id: string) => document.getElementById(`reply-${id}`)!;

describe("the reply that helped", () => {
  it("lets the author choose a reply of someone else, and moves it to the top", async () => {
    show();
    const buttons = await screen.findAllByTestId("response-helpful-choose");
    // Not under Bob's own reply.
    expect(buttons.map((one) => one.getAttribute("aria-label"))).toEqual([
      "Cette réponse m’a aidé (Carol)",
      "Cette réponse m’a aidé (Alice Mentor)",
    ]);
    expect(screen.queryByTestId("helper-recognition")).toBeNull();

    fireEvent.click(buttons[1]!);
    await waitFor(() => expect(order()).toEqual(["r2", "r1", "r3"]));
    expect(calls[0]).toEqual({
      method: "PUT",
      url: "/api/help-requests/req-1/helpful-response",
      body: { responseId: "r2" },
    });
    expect(within(item("r2")).getByTestId("response-helpful").textContent).toBe("A aidé Bob Dev");
    expect(document.activeElement).toBe(item("r2"));
    // The title and the summary of the page are drawn by the server.
    expect(refresh).toHaveBeenCalledTimes(1);
    // The other reply can still be chosen instead, or get a +1 on the profile.
    expect(within(item("r1")).getByTestId("response-helpful-choose")).toBeTruthy();
    expect(within(item("r1")).getByTestId("response-give-certification")).toBeTruthy();
    expect(within(item("r2")).queryByTestId("response-give-certification")).toBeNull();
  });

  it("offers the +1 on the spot, and never gives it by itself", async () => {
    helpful = "r2";
    status = "resolved";
    show();
    const box = await screen.findByTestId("helper-recognition");
    expect(box.textContent).toContain("C’est à vous de choisir.");
    expect(calls).toEqual([]);

    fireEvent.click(within(box).getByRole("button", { name: "Donner un +1 à Alice Mentor" }));
    // The tag of the request is selected first.
    expect((screen.getByTestId("certification-skill") as HTMLSelectElement).value).toBe("s-react");
    fireEvent.click(screen.getByTestId("certification-submit"));
    expect((await screen.findByTestId("helper-recognition-given")).textContent).toBe(
      "Vous avez donné un +1 à Alice Mentor : React.",
    );
    expect(calls).toEqual([
      { method: "POST", url: `/api/users/${ALICE}/certifications`, body: { skillId: "s-react" } },
    ]);
    // A +1 may have to be signed: the prompt is there, as on the profile.
    expect(screen.getByText("signing prompt")).toBeTruthy();
    // Another skill can still be confirmed.
    expect(within(box).getByRole("button", { name: "Confirmer une autre compétence" })).toBeTruthy();
  });

  it("takes the mark off", async () => {
    helpful = "r2";
    status = "resolved";
    show();
    fireEvent.click(await screen.findByTestId("response-helpful-remove"));
    await waitFor(() => expect(order()).toEqual(["r1", "r2", "r3"]));
    expect(calls).toEqual([
      { method: "DELETE", url: "/api/help-requests/req-1/helpful-response" },
    ]);
    expect(screen.queryByTestId("response-helpful")).toBeNull();
  });

  it("shows everyone which reply helped, without any button", async () => {
    helpful = "r2";
    status = "resolved";
    for (const who of [CAROL, ALICE, null]) {
      viewer = who;
      show();
      await waitFor(() => expect(screen.queryAllByTestId("response-item-owned").length).toBe(who ? 1 : 0));
      expect(order()).toEqual(["r2", "r1", "r3"]);
      expect(screen.getByTestId("response-helpful").textContent).toBe("A aidé Bob Dev");
      expect(screen.queryByTestId("response-helpful-choose")).toBeNull();
      expect(screen.queryByTestId("response-helpful-remove")).toBeNull();
      expect(screen.queryByTestId("helper-recognition")).toBeNull();
      cleanup();
    }
  });

  it("says why when the reply is gone", async () => {
    refuse = true;
    show();
    fireEvent.click((await screen.findAllByTestId("response-helpful-choose"))[0]!);
    expect((await screen.findByRole("alert")).textContent).toBeTruthy();
    expect(order()).toEqual(["r1", "r2", "r3"]);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("lets the author open a resolved request again", async () => {
    helpful = "r2";
    status = "resolved";
    show(<HelpRequestOwnerActions requestId="req-1" authorId={BOB} status="resolved" />);
    fireEvent.click(await screen.findByRole("button", { name: "Rouvrir la demande" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(calls).toEqual([
      { method: "PATCH", url: "/api/help-requests/req-1", body: { status: "open" } },
    ]);
  });
});
