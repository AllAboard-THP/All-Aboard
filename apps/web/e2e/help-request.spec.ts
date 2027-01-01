import { test, expect } from "@playwright/test";

const loginPassword =
  process.env.MVP_LOGIN_PASSWORD ?? "ci-test-login-password";

/** > 6 mots pour éviter le stub Rubberduck (pas de redirect sinon). */
function e2eTitle(label: string): string {
  return `Demande E2E Playwright ${label} avec titre assez long ${Date.now()}`;
}

async function loginAs(page: import("@playwright/test").Page, email: string) {
  const res = await page.request.post("/api/auth/login", {
    data: { email, password: loginPassword },
  });
  expect(res.ok()).toBeTruthy();
}

async function loginAsBob(page: import("@playwright/test").Page) {
  await loginAs(page, "bob@dev.local");
}

async function postReply(
  page: import("@playwright/test").Page,
  requestId: string,
  body: string,
) {
  const res = await page.request.post(`/api/help-requests/${requestId}/responses`, {
    data: { body },
  });
  expect(res.ok()).toBeTruthy();
}

async function createHelpRequest(page: import("@playwright/test").Page, title: string) {
  await loginAsBob(page);
  await page.goto("/help/new");
  await expect(page.getByText("Publier une demande d’aide")).toBeVisible();
  await expect(page.getByRole("button", { name: "Publier" })).toBeVisible({
    timeout: 15_000,
  });

  await page.getByLabel("Titre de la demande").fill(title);
  await page.getByRole("button", { name: "Publier" }).click();

  await expect(page).toHaveURL(/\/requests\/[0-9a-f-]+/, { timeout: 30_000 });
}

test.describe("parcours création demande", () => {
  test("création redirige vers le détail avec titre et réponses vides", async ({
    page,
  }) => {
    const title = e2eTitle("détail");
    await createHelpRequest(page, title);

    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByTestId("responses-empty")).toBeVisible();
    await expect(page.getByText("Par", { exact: true })).toBeVisible();
    // The author shows by name, linked to their public profile (not the raw uuid).
    const authorLink = page.getByRole("link", { name: "Bob Dev" });
    await expect(authorLink).toBeVisible();
    await expect(authorLink).toHaveAttribute("href", /\/users\/[0-9a-f-]{36}$/i);
  });

  test("retour feed après création et recherche filtrée", async ({ page }) => {
    const title = e2eTitle("feed");
    await createHelpRequest(page, title);
    const detailUrl = page.url();

    await page.getByRole("link", { name: "Retour au feed" }).click();
    await expect(page).toHaveURL(/\/feed\/?$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Feed communautaire" }),
    ).toBeVisible();

    const searchTerm = title.slice(0, 40);
    await page.getByRole("searchbox", { name: "Rechercher dans le feed" }).fill(searchTerm);
    await page.getByRole("button", { name: "Rechercher" }).click();
    await expect(page).toHaveURL(/\/feed\?q=/);

    await expect(
      page.getByTestId("feed-ssr-list").getByRole("link", { name: title }),
    ).toBeVisible({ timeout: 15_000 });

    await page.goto(detailUrl);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  });
});

test.describe("demandes similaires", () => {
  test("le titre en montre une déjà résolue, sans rien bloquer", async ({ page, context }) => {
    // Two words that no other request holds. The tag makes the first one a subject.
    const subject = `zorglub${Date.now()}`;
    const words = `${subject} bulgroz${Date.now()}`;
    await loginAsBob(page);
    const createRes = await page.request.post("/api/help-requests", {
      data: { title: `Pourquoi ${words} tourne en boucle`, tags: [subject] },
    });
    expect(createRes.ok()).toBeTruthy();
    const requestId = ((await createRes.json()) as { item: { id: string } }).item.id;
    await loginAs(page, "alice@dev.local");
    await postReply(page, requestId, "Videz le cache, puis relancez.");
    await loginAsBob(page);
    const detail = await page.request.get(`/api/help-requests/${requestId}`);
    const { responses } = (await detail.json()) as { responses: { id: string }[] };
    const helpful = await page.request.put(`/api/help-requests/${requestId}/helpful-response`, {
      data: { responseId: responses[0]!.id },
    });
    expect(helpful.ok()).toBeTruthy();

    await page.goto("/help/new");
    await expect(page.getByRole("button", { name: "Publier" })).toBeVisible({ timeout: 15_000 });
    const title = `Mon ${words} ne marche plus depuis hier`;
    await page.getByLabel("Titre de la demande").fill(title);
    const similar = page.getByTestId("similar-request");
    await expect(similar).toHaveCount(1, { timeout: 15_000 });
    await expect(similar).toContainText("Résolue");
    await expect(similar).toContainText("Videz le cache, puis relancez.");
    await expect(similar).toContainText("La réponse de Alice Mentor a aidé");

    // It opens beside the form, which keeps what was typed.
    const opened = context.waitForEvent("page");
    await similar.getByRole("link").click();
    const tab = await opened;
    await expect(tab).toHaveURL(new RegExp(`/requests/${requestId}$`), { timeout: 30_000 });
    await tab.close();
    await expect(page.getByLabel("Titre de la demande")).toHaveValue(title);

    await page.getByRole("button", { name: "Publier" }).click();
    await expect(page).toHaveURL(/\/requests\/[0-9a-f-]+/, { timeout: 30_000 });
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  });
});

test.describe("code dans une réponse", () => {
  test("l'auteur ajoute, modifie puis retire le code de sa réponse", async ({ page }) => {
    await createHelpRequest(page, e2eTitle("code"));

    await page.getByRole("textbox", { name: "Votre réponse" }).fill("Essayez ceci.");
    await page.getByRole("button", { name: "Ajouter du code" }).click();
    await page.getByRole("textbox", { name: "Extrait de code" }).fill("  load();\n  render();");
    await page.getByRole("textbox", { name: "Langage du code" }).fill("javascript");
    await page.getByRole("button", { name: "Publier la réponse" }).click();

    const code = page.getByTestId("response-code");
    await expect(code).toContainText("load();", { timeout: 15_000 });
    await expect(code).toContainText("javascript");
    await expect(page.getByTestId("response-code-fields")).toHaveCount(0);

    await page.getByTestId("response-edit-button").click();
    await page.getByRole("textbox", { name: "Extrait de code" }).fill("reload();");
    await page.getByTestId("response-save-button").click();
    await expect(code).toContainText("reload();");
    await expect(code).toContainText("javascript");

    await page.getByTestId("response-edit-button").click();
    await page.getByRole("button", { name: "Retirer le code" }).click();
    await page.getByTestId("response-save-button").click();
    await expect(code).toHaveCount(0);
    await expect(page.getByTestId("response-item-owned")).toContainText("Essayez ceci.");
  });
});

test.describe("cette réponse m'a aidé", () => {
  test("l'auteur retient une réponse, la demande est résolue, puis il la rouvre", async ({
    page,
  }) => {
    await loginAsBob(page);
    const createRes = await page.request.post("/api/help-requests", {
      data: { title: e2eTitle("réponse utile") },
    });
    expect(createRes.ok()).toBeTruthy();
    const requestId = ((await createRes.json()) as { item: { id: string } }).item.id;
    await loginAs(page, "admin@dev.local");
    await postReply(page, requestId, "Première piste");
    await loginAs(page, "alice@dev.local");
    await postReply(page, requestId, "La bonne solution");

    // Alice wrote it: only Bob can say that it helped.
    await page.goto(`/requests/${requestId}`);
    await expect(page.getByTestId("response-item-owned")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("response-helpful-choose")).toHaveCount(0);

    await loginAsBob(page);
    await page.goto(`/requests/${requestId}`);
    const items = page.getByTestId("response-item");
    await expect(items.first()).toContainText("Première piste");
    await page
      .getByRole("button", { name: "Cette réponse m’a aidé (Alice Mentor)" })
      .click();
    await expect(items.first()).toContainText("La bonne solution", { timeout: 15_000 });
    await expect(items.first().getByTestId("response-helpful")).toHaveText("A aidé Bob Dev");
    // Drawn by the server, which can take a few seconds in development.
    await expect(page.getByTestId("help-request-resolved-badge")).toBeVisible({
      timeout: 15_000,
    });
    // Offered on the spot, not given.
    await items.first().getByRole("button", { name: "Donner un +1 à Alice Mentor" }).click();
    await expect(page.getByTestId("certification-form")).toBeVisible();

    await page.getByTestId("help-request-reopen-button").click();
    await expect(page.getByTestId("response-helpful")).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByTestId("help-request-resolve-button")).toBeVisible({
      timeout: 15_000,
    });
    await expect(items.first()).toContainText("Première piste");
  });
});

test.describe("raccourci +1 sous les réponses", () => {
  test("l'auteur de la demande peut donner un +1 à chaque autre membre", async ({
    page,
  }) => {
    // Through the API: the page keeps its first render for a minute, so it must not be opened
    // before the replies exist.
    await loginAsBob(page);
    const createRes = await page.request.post("/api/help-requests", {
      data: { title: e2eTitle("+1") },
    });
    expect(createRes.ok()).toBeTruthy();
    const requestId = ((await createRes.json()) as { item: { id: string } }).item.id;
    await postReply(page, requestId, "Précision de Bob");

    await loginAs(page, "alice@dev.local");
    await postReply(page, requestId, "Réponse d'Alice");
    await loginAs(page, "admin@dev.local");
    await postReply(page, requestId, "Réponse de l'admin");

    // A replier did not ask: no shortcut for them.
    await page.goto(`/requests/${requestId}`);
    await expect(page.getByTestId("response-item-owned")).toBeVisible();
    await expect(page.getByTestId("response-give-certification")).toHaveCount(0);

    await loginAsBob(page);
    await page.goto(`/requests/${requestId}`);
    await expect(page.getByTestId("response-item")).toHaveCount(3);
    const shortcuts = page.getByTestId("response-give-certification");
    await expect(shortcuts).toHaveText([
      "Donner un +1 à Alice Mentor",
      "Donner un +1 à Admin Dev",
    ]);

    await shortcuts.first().click();
    await expect(page).toHaveURL(/\/users\/[0-9a-f-]{36}#certifications$/i, {
      timeout: 30_000,
    });
  });
});

test.describe("pages passkey", () => {
  test("login page renders passkey CTA", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByTestId("login-page-card")).toBeVisible({
      timeout: 30_000,
    });
    await expect(
      page.getByRole("heading", { level: 1, name: "Se connecter avec une passkey" }),
    ).toBeVisible();
    await expect(page.getByTestId("passkey-login-form")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Utiliser une passkey" }),
    ).toBeVisible();
  });

  test("register page renders passkey form", async ({ page }) => {
    await page.goto("/register");
    await expect(
      page.getByRole("heading", { level: 1, name: "Créer un compte" }),
    ).toBeVisible();
    await expect(page.getByTestId("passkey-register-form")).toBeVisible();
    await expect(
      page.getByRole("textbox", { name: "Nom complet" }),
    ).toBeVisible();
    await expect(page.getByLabel(/mot de passe/i)).toHaveCount(0);
  });
});
