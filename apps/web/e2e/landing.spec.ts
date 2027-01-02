import { test, expect } from "@playwright/test";

const loginPassword =
  process.env.MVP_LOGIN_PASSWORD ?? "ci-test-login-password";

async function login(
  page: import("@playwright/test").Page,
  email: string,
) {
  const res = await page.request.post("/api/auth/login", {
    data: { email, password: loginPassword },
  });
  expect(res.ok()).toBeTruthy();
}

test.describe("landing publique", () => {
  test("visiteur voit la présentation sans formulaire embarqué", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByTestId("landing-presentation-body")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByText("Entraide étudiante en temps réel")).toBeVisible();
    await expect(page.getByTestId("passkey-login-form")).toHaveCount(0);
    await expect(page.getByTestId("login-page-card")).toHaveCount(0);
  });

  test("le reflet accompagne les titres et laisse l’inscription intacte", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");
    const landing = page.getByTestId("landing-presentation-body");
    const active = landing.locator("section[data-honey]");
    const hero = landing.locator("#landing-title");
    const chapter = landing.locator("#landing-ask");
    const end = landing.locator("#rejoindre section");

    await expect(active.locator("h1")).toBeVisible();
    await expect(hero).not.toHaveCSS("animation-name", "none");
    await landing.locator('a[href="#parcours"]').click();
    await expect(active.locator("#landing-ask")).toBeVisible();
    await expect(chapter).not.toHaveCSS("animation-name", "none");
    await expect(active).not.toHaveCSS("animation-name", "none");

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(end).toHaveCSS("opacity", "1");
    await expect(active).toHaveCount(0);
    await expect(end).toHaveCSS("animation-name", "none");
    await expect(end.locator("h2")).toHaveCSS("animation-name", "none");

    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(active.locator("h1")).toBeVisible();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(active).toHaveCount(0);
    await expect(hero).toHaveCSS("animation-name", "none");
  });

  test("le bouton connexion du header mène au formulaire", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Se connecter" }).click();
    await expect(page).toHaveURL(/\/login\/?$/);
    await expect(page.getByTestId("login-page-card")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByTestId("passkey-login-form")).toBeVisible();
  });

  test("un cookie invalide laisse la landing et les formulaires accessibles", async ({
    page,
    context,
    baseURL,
  }) => {
    await context.addCookies([
      { name: "access_token", value: "invalid-session", url: baseURL!, httpOnly: true },
    ]);

    await page.goto("/");
    await expect(page.getByTestId("landing-presentation-body")).toBeVisible();

    await page.getByRole("button", { name: "Se connecter" }).click();
    await expect(page.getByTestId("login-page-card")).toBeVisible();

    await page.goto("/register");
    await expect(page.getByTestId("register-page-card")).toBeVisible();
  });

  test("utilisateur connecté est redirigé vers le feed", async ({ page }) => {
    await login(page, "bob@dev.local");
    await page.goto("/");
    await expect(page).toHaveURL(/\/feed\/?$/, { timeout: 30_000 });
    await expect(
      page.getByRole("heading", { level: 1, name: "Feed communautaire" }),
    ).toBeVisible();
  });
});
