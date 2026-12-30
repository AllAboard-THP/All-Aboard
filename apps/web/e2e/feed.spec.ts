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
