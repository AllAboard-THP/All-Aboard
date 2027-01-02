import { test, expect } from "@playwright/test";

const loginPassword =
  process.env.MVP_LOGIN_PASSWORD ?? "ci-test-login-password";

test.describe("resource authors", () => {
  test("a visitor opens the author's profile and is never shown an email", async ({
    page,
  }) => {
    await page.goto("/resources");
    const authorLink = page
      .getByTestId("resources-list")
      .locator('a[href*="/users/"]')
      .first();
    await expect(authorLink).toBeVisible({ timeout: 30_000 });
    expect((await page.content()).match(/[\w.+-]+@dev\.local/g)).toBeNull();

    const name = (await authorLink.innerText()).replace(/^Par\s+/, "");
    await authorLink.click();
    await expect(
      page.getByRole("heading", { level: 1, name, exact: true }),
    ).toBeVisible({ timeout: 30_000 });
  });

  test("a student edits, then deletes, the resource they proposed", async ({
    page,
  }) => {
    const login = await page.request.post("/api/auth/login", {
      data: { email: "bob@dev.local", password: loginPassword },
    });
    expect(login.ok()).toBeTruthy();

    const subjects = (await (await page.request.get("/api/subjects")).json()) as {
      items: Array<{ id: string }>;
    };
    const title = `Ressource E2E auteur ${Date.now()}`;
    const created = await page.request.post("/api/resources", {
      data: {
        title,
        body: "Contenu proposé par son auteur.",
        subjectId: subjects.items[0]!.id,
      },
    });
    expect(created.ok()).toBeTruthy();
    const { item } = (await created.json()) as {
      item: { id: string; status: string };
    };
    // Not reviewed yet: only its author and mentors can open it.
    expect(item.status).toBe("pending");

    await page.goto(`/resources/${item.id}`);
    await page
      .getByTestId("resource-owner-actions")
      .getByRole("link", { name: "Modifier" })
      .click({ timeout: 30_000 });
    await page.getByLabel("Titre", { exact: true }).fill(`${title} corrigée`);
    await page.getByRole("button", { name: "Enregistrer" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: `${title} corrigée` }),
    ).toBeVisible({ timeout: 30_000 });

    await page.getByTestId("resource-delete-button").click();
    await page.getByTestId("resource-delete-confirm-button").click();
    await expect(page).toHaveURL(/\/resources$/, { timeout: 30_000 });
    const deleted = await page.request.get(`/api/resources/${item.id}`);
    expect(deleted.status()).toBe(404);
  });
});
