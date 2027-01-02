import { test, expect, type Page } from "@playwright/test";

const loginPassword =
  process.env.MVP_LOGIN_PASSWORD ?? "ci-test-login-password";

async function login(page: Page, email: string) {
  const res = await page.request.post("/api/auth/login", {
    data: { email, password: loginPassword },
  });
  expect(res.ok()).toBeTruthy();
}

/**
 * The web caches these pages for a minute. Each test opens the page before the
 * change, so that the old version is in the cache when the member comes back.
 */
test.describe("members see their changes on the next page", () => {
  test("the new title of a help request shows on its page and in the feed", async ({
    page,
  }) => {
    await login(page, "bob@dev.local");
    const title = `Demande E2E cache avec un titre assez long ${Date.now()}`;
    const created = await page.request.post("/api/help-requests", {
      data: { title, body: "Le titre va changer juste après." },
    });
    expect(created.ok()).toBeTruthy();
    const { item } = (await created.json()) as { item: { id: string } };

    const feedList = page.getByTestId("feed-ssr-list");
    await page.goto("/feed");
    await expect(feedList.getByRole("link", { name: title })).toBeVisible({
      timeout: 30_000,
    });
    await page.goto(`/requests/${item.id}`);
    await expect(
      page.getByRole("heading", { level: 1, name: title, exact: true }),
    ).toBeVisible({ timeout: 30_000 });

    await page
      .getByTestId("help-request-owner-actions")
      .getByRole("link", { name: "Modifier" })
      .click({ timeout: 30_000 });
    const newTitle = `${title} corrigé`;
    await page.getByLabel("Titre de la demande").fill(newTitle);
    await page.getByRole("button", { name: "Enregistrer" }).click();

    await expect(page).toHaveURL(new RegExp(`/requests/${item.id}$`), {
      timeout: 30_000,
    });
    const newHeading = page.getByRole("heading", {
      level: 1,
      name: newTitle,
      exact: true,
    });
    await expect(newHeading).toBeVisible({ timeout: 30_000 });
    await page.goto(`/requests/${item.id}`);
    await expect(newHeading).toBeVisible({ timeout: 30_000 });
    await page.goto("/feed");
    await expect(feedList.getByRole("link", { name: newTitle })).toBeVisible({
      timeout: 30_000,
    });
  });

  test("a resource deleted by its mentor leaves the list", async ({ page }) => {
    // The resource of a mentor is published at once, without a review.
    await login(page, "alice@dev.local");
    const subjects = (await (await page.request.get("/api/subjects")).json()) as {
      items: Array<{ id: string }>;
    };
    const title = `Ressource E2E cache ${Date.now()}`;
    const created = await page.request.post("/api/resources", {
      data: {
        title,
        body: "Cette ressource sera supprimée juste après.",
        subjectId: subjects.items[0]!.id,
      },
    });
    expect(created.ok()).toBeTruthy();

    const list = page.getByTestId("resources-list");
    const resourceLink = list.getByRole("link", { name: title });
    await page.goto("/resources");
    await expect(resourceLink).toBeVisible({ timeout: 30_000 });
    await resourceLink.click();
    await page.getByTestId("resource-delete-button").click({ timeout: 30_000 });
    await page.getByTestId("resource-delete-confirm-button").click();

    await expect(page).toHaveURL(/\/resources$/, { timeout: 30_000 });
    await expect(list).toBeVisible({ timeout: 30_000 });
    await expect(resourceLink).toHaveCount(0);
    await page.goto("/resources");
    await expect(list).toBeVisible({ timeout: 30_000 });
    await expect(resourceLink).toHaveCount(0);
  });

  test("a new project, then its open spot, show in the feed", async ({ page }) => {
    await login(page, "bob@dev.local");
    const title = `Projet E2E ${Date.now()}`;
    await page.goto("/feed");
    await expect(page.getByTestId("feed-ssr-list")).toBeVisible({ timeout: 30_000 });

    const created = await page.request.post("/api/projects", {
      data: { title, summary: "Une carte des pistes cyclables." },
    });
    expect(created.ok()).toBeTruthy();
    const { item } = (await created.json()) as { item: { id: string } };
    const line = page.getByTestId("feed-project").filter({ hasText: title });
    await page.goto("/feed");
    await expect(line).toContainText("Nouveau projet", { timeout: 30_000 });

    const opened = await page.request.post(`/api/projects/${item.id}/spots`, {
      data: { title: "Design de la carte", description: "Dessiner la légende de la carte." },
    });
    expect(opened.ok()).toBeTruthy();
    await page.goto("/feed");
    await expect(line).toHaveCount(1, { timeout: 30_000 });
    await expect(line).toContainText("Design de la carte");

    await page.request.delete(`/api/projects/${item.id}`);
    await page.goto("/feed");
    await expect(page.getByTestId("feed-ssr-list")).toBeVisible({ timeout: 30_000 });
    await expect(line).toHaveCount(0);
  });
});
