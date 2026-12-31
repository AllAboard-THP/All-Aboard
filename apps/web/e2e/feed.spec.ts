import { test, expect } from "@playwright/test";

test.describe("parcours feed MVP", () => {
  test("home affiche le feed communautaire", async ({ page }) => {
    await page.goto("/feed");
    await expect(
      page.getByRole("heading", { level: 1, name: "Feed communautaire" }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("link", { name: "Nouvelle demande" }).first(),
    ).toBeVisible();
  });

  test("navigation shell — feed et nouvelle demande", async ({ page }) => {
    await page.goto("/feed");
    // The address changes once the page is ready, and `next dev` compiles it on
    // the first visit: on a busy CI machine that takes more than 5 seconds.
    await page.getByRole("link", { name: "Nouvelle demande" }).first().click();
    await expect(page).toHaveURL(/\/help\/new/, { timeout: 30_000 });
    await page.getByRole("link", { name: "Entraide" }).click();
    await expect(page).toHaveURL(/\/feed\/?$/, { timeout: 30_000 });
  });
});

test.describe("demandes proposées à un membre", () => {
  const password = process.env.MVP_LOGIN_PASSWORD ?? "ci-test-login-password";
  const loginAs = async (page: import("@playwright/test").Page, email: string) => {
    const res = await page.request.post("/api/auth/login", { data: { email, password } });
    expect(res.ok()).toBeTruthy();
  };

  test("une demande sans réponse arrive chez un mentor de la matière, puis le quitte", async ({
    page,
  }) => {
    // A visitor has no list of their own.
    await page.goto("/feed");
    await expect(page.getByTestId("feed-state-open")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("feed-state-for_you")).toHaveCount(0);

    const title = `Demande E2E pour un mentor Rails avec titre assez long ${Date.now()}`;
    await loginAs(page, "bob@dev.local");
    const created = await page.request.post("/api/help-requests", {
      data: { title, tags: ["rails"] },
    });
    expect(created.ok()).toBeTruthy();
    const { item } = (await created.json()) as { item: { id: string } };

    // Alice chose Rails as a mentor.
    await loginAs(page, "alice@dev.local");
    await page.goto("/feed");
    await page.getByTestId("feed-state-for_you").click();
    const list = page.getByTestId("suggestions-list");
    const line = list.getByTestId("post-card").filter({ hasText: title });
    await expect(line).toBeVisible({ timeout: 15_000 });
    await expect(line.getByTestId("post-card-note")).toContainText("Rails");

    const reply = await page.request.post(`/api/help-requests/${item.id}/responses`, {
      data: { body: "Voici une piste." },
    });
    expect(reply.ok()).toBeTruthy();
    await page.goto("/feed?state=for_you");
    await expect(page.getByTestId("suggestions-basis")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(title)).toHaveCount(0);
  });
});
