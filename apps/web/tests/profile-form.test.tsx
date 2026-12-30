import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";

import type { AuthMeResponse } from "@allaboard/types";
import { ProfileForm } from "@/components/features/profile-form";
import { renderWithI18n } from "./i18n-test-utils";

vi.mock("@/components/features/passkey-manager", () => ({
  PasskeyManager: () => <div data-testid="passkey-manager-stub" />,
}));

vi.mock("@/components/features/member-account-card", () => ({
  MemberAccountCard: () => <div data-testid="member-account-card-stub" />,
}));

vi.mock("@/components/features/google-account-card", () => ({
  GoogleAccountCard: () => <div data-testid="google-account-card-stub" />,
}));

vi.mock("@/components/features/github-account-card", () => ({
  GithubAccountCard: () => <div data-testid="github-account-card-stub" />,
}));

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

const fetchMock = vi.fn();

function renderProfileForm(profile?: Partial<AuthMeResponse>) {
  const initialProfile: AuthMeResponse = {
    userId: "uuid-bob",
    role: "student",
    fullName: "Bob Dev",
    displayName: "Bob Dev",
    headline: "Rails learner",
    bio: "Hello",
    notifyOnComment: true,
    notifyOnMessage: false,
    ...profile,
  };
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  return renderWithI18n(
    <QueryClientProvider client={queryClient}>
      <ProfileForm initialProfile={initialProfile} subjects={[]} locale="fr" />
    </QueryClientProvider>,
  );
}

describe("ProfileForm", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ item: { id: "uuid-bob" } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("submits profile updates via PATCH /api/users/me", async () => {
    renderProfileForm({ avatarUrl: "https://api/old.webp" });

    fireEvent.change(screen.getByLabelText("Accroche"), {
      target: { value: "Next.js fan" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/users/me",
        expect.objectContaining({
          method: "PATCH",
          credentials: "include",
        }),
      );
    });

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const body = JSON.parse(String(init.body)) as { headline: string };
    expect(body.headline).toBe("Next.js fan");
    // The photo is saved on its own: an old address here would undo a new one.
    expect(body).not.toHaveProperty("avatarUrl");
    // The app sends no email.
    expect(screen.queryByText("Notifications par e-mail")).toBeNull();
    // An API older than the site does not know these options: neither shown nor sent.
    expect(body).not.toHaveProperty("notifyOnComment");
    expect(screen.queryByLabelText(/^Réponses/)).toBeNull();
    expect(body).not.toHaveProperty("notifyOnMission");
    expect(body).not.toHaveProperty("notifyOnMessage");
    expect(screen.queryByLabelText(/^Missions/)).toBeNull();
    expect(screen.queryByLabelText("Messages privés")).toBeNull();
  });

  it("turns mission notifications off", async () => {
    renderProfileForm({ notifyOnMission: true });
    const option = screen.getByLabelText<HTMLInputElement>(/^Missions/);
    expect(option.checked).toBe(true);
    fireEvent.click(option);
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(String(init.body))).toMatchObject({ notifyOnMission: false });
  });

  it("turns reply notifications off", async () => {
    renderProfileForm({ notifyOnMission: true });
    const option = screen.getByLabelText<HTMLInputElement>("Réponses à mes demandes d’aide");
    expect(option.checked).toBe(true);
    fireEvent.click(option);
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(String(init.body))).toMatchObject({
      notifyOnMission: true,
      notifyOnComment: false,
    });
  });

  it("turns private message notifications back on", async () => {
    renderProfileForm({ notifyOnMission: true, notifyOnMessage: false });
    const option = screen.getByLabelText<HTMLInputElement>("Messages privés");
    expect(option.checked).toBe(false);
    fireEvent.click(option);
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(String(init.body))).toMatchObject({
      notifyOnMission: true,
      notifyOnMessage: true,
    });
  });
});
