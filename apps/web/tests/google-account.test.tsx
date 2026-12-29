import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET as connect } from "@/app/api/me/google/connect/route";
import { GoogleAccountCard } from "@/components/features/google-account-card";
import { LandingAuthLoginPage } from "@/components/features/landing-auth-login-page";
import { googleResultOf } from "@/lib/google-link";
import { renderWithI18n } from "./i18n-test-utils";

const token = vi.fn<() => string | undefined>();
const fetchMock = vi.fn();
let query = "";

vi.mock("@/components/features/auth-page-shell", () => ({
  AuthPageShell: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/components/features/passkey-login-form", () => ({
  PasskeyLoginForm: ({ returnTo }: { returnTo?: string }) => <p>passkey then {returnTo}</p>,
}));
vi.mock("@/i18n/navigation", () => ({ Link: () => null }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(query) }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (token() ? { value: token() } : undefined) }),
}));

beforeEach(() => {
  query = "";
  fetchMock.mockReset();
  token.mockReset().mockReturnValue("jwt");
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("API_URL", "http://api.test:4000");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("GoogleAccountCard", () => {
  function show(state: { configured: boolean; account: { email: string | null } | null }) {
    fetchMock.mockResolvedValue(Response.json(state));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    renderWithI18n(
      <QueryClientProvider client={client}>
        <GoogleAccountCard />
      </QueryClientProvider>,
      { locale: "en" },
    );
  }

  it("is hidden when Google is not configured", async () => {
    show({ configured: false, account: null });
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.queryByTestId("google-account-card")).toBeNull();
  });

  it("offers to connect, and says why the last try failed", async () => {
    query = "google=already_linked";
    show({ configured: true, account: null });
    const link = await screen.findByTestId("google-connect");
    expect(link.getAttribute("href")).toBe("/api/me/google/connect");
    expect(screen.getByRole("alert").textContent).toMatch(/another All-Aboard member/);
  });

  it("shows the connected account and no button", async () => {
    query = "google=linked";
    show({ configured: true, account: { email: "ada@example.com" } });
    expect(await screen.findByText("Connected account: ada@example.com")).toBeTruthy();
    expect(screen.queryByTestId("google-connect")).toBeNull();
    expect(screen.getByRole("status").textContent).toMatch(/You can now sign in with it/);
  });

  it("ignores a result it does not know", () => {
    expect(googleResultOf("linked")).toBe("linked");
    expect(googleResultOf("<script>")).toBeNull();
  });
});

describe("GET /api/me/google/connect", () => {
  it("leaves for Google with the session of the member", async () => {
    fetchMock.mockResolvedValue(
      new Response(null, { status: 302, headers: { location: "https://accounts.google.com/x" } }),
    );
    const res = await connect();
    expect(res.headers.get("location")).toBe("https://accounts.google.com/x");
    expect(fetchMock).toHaveBeenCalledWith(
      "http://api.test:4000/me/google/connect",
      expect.objectContaining({ headers: { authorization: "Bearer jwt" }, redirect: "manual" }),
    );
  });

  it("always lands on a page", async () => {
    fetchMock.mockResolvedValue(Response.json({ error: "oauth_not_configured" }, { status: 503 }));
    expect((await connect()).headers.get("location")).toBe("/profile?google=failed");
    token.mockReturnValue(undefined);
    expect((await connect()).headers.get("location")).toBe("/login?returnTo=%2Fprofile");
  });
});

describe("LandingAuthLoginPage", () => {
  it("explains what to do when Google may not open the account", () => {
    renderWithI18n(<LandingAuthLoginPage returnTo="/profile" googleAccountExists />, {
      locale: "en",
    });
    const alert = screen.getByTestId("google-account-exists").textContent;
    expect(alert).toMatch(/Sign in with your passkey, then connect Google from your profile/);
    expect(alert).toMatch(/Not your account\? Contact the team/);
    expect(screen.getByText("passkey then /profile")).toBeTruthy();
  });

  it("says nothing on a normal visit", () => {
    renderWithI18n(<LandingAuthLoginPage />, { locale: "en" });
    expect(screen.queryByTestId("google-account-exists")).toBeNull();
  });
});
