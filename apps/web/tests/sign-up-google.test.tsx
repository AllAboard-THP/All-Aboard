import { cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import RegisterPage from "@/app/[locale]/(public)/register/page";
import { renderWithI18n } from "./i18n-test-utils";

const fetchMock = vi.fn();

vi.mock("@/components/features/auth-page-shell", () => ({
  AuthPageShell: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/components/features/passkey-register-form", () => ({
  PasskeyRegisterForm: () => <p>passkey form</p>,
}));
vi.mock("@/i18n/navigation", () => ({ Link: () => null, redirect: vi.fn() }));
vi.mock("@/lib/init-page-locale", () => ({ initPageLocale: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("API_URL", "http://api.test:4000");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** The sign-up page, as the server renders it. */
async function open() {
  const page = await RegisterPage({
    params: Promise.resolve({ locale: "en" }),
    searchParams: Promise.resolve({}),
  });
  renderWithI18n(page, { locale: "en" });
  expect(screen.getByText("passkey form")).toBeTruthy();
  return screen.queryByRole("button", { name: /google/i });
}

describe("Google on the sign-up page", () => {
  it("is offered when the server has Google sign-in", async () => {
    fetchMock.mockResolvedValue(Response.json({ configured: true }));
    expect(await open()).not.toBeNull();
    expect(fetchMock.mock.calls[0]![0]).toBe("http://api.test:4000/auth/google/config");
  });

  it.each([
    ["the server has no Google keys", () => Response.json({ configured: false })],
    ["the API is an older version", () => Response.json({ error: "not_found" }, { status: 404 })],
    ["the API does not answer", () => Promise.reject(new Error("down"))],
  ])("is hidden when %s, with its separator", async (_why, answer) => {
    fetchMock.mockImplementation(async () => answer());
    expect(await open()).toBeNull();
    expect(screen.queryByRole("separator")).toBeNull();
    expect(document.querySelector('[data-slot="separator"]')).toBeNull();
  });
});
