import { test, expect, type Locator, type Page } from "@playwright/test";

const loginPassword =
  process.env.MVP_LOGIN_PASSWORD ?? "ci-test-login-password";

/** A photo drawn by the browser, larger than the crop sent to the server. */
async function drawPhoto(page: Page): Promise<Buffer> {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1600;
    canvas.height = 1200;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#14614f";
    context.fillRect(0, 0, 1600, 1200);
    context.fillStyle = "#80ffda";
    context.fillRect(500, 300, 600, 600);
    return canvas.toDataURL("image/png");
  });
  return Buffer.from(dataUrl.split(",")[1]!, "base64");
}

/** The browser really got the image: a broken address has no natural size. */
async function expectPhoto(image: Locator) {
  await expect(image).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBe(512);
}

test("a member adds a profile photo, everyone sees it, then they remove it", async ({
  page,
  browser,
}) => {
  const login = await page.request.post("/api/auth/login", {
    data: { email: "bob@dev.local", password: loginPassword },
  });
  expect(login.ok()).toBeTruthy();
  const me = (await (await page.request.get("/api/auth/me")).json()) as {
    userId: string;
  };

  await page.goto("/profile");
  const field = page.getByTestId("profile-avatar-field");
  await expect(field).toBeVisible({ timeout: 30_000 });
  await field.locator('input[type="file"]').setInputFiles({
    name: "me.png",
    mimeType: "image/png",
    buffer: await drawPhoto(page),
  });
  await page
    .getByRole("dialog", { name: "Recadrer la photo" })
    .getByRole("button", { name: "Enregistrer la photo" })
    .click();
  await expect(field.getByText("Photo enregistrée.")).toBeVisible({
    timeout: 30_000,
  });
  await expectPhoto(field.getByRole("img"));

  // Saving the rest of the profile leaves the photo alone.
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText("Profil mis à jour.")).toBeVisible();

  const visitor = await browser.newContext({ locale: "fr-FR" });
  const publicProfile = await visitor.newPage();
  const publicPhoto = publicProfile.locator('main [data-slot="avatar"] img').first();
  await publicProfile.goto(new URL(`/users/${me.userId}`, page.url()).href);
  await expectPhoto(publicPhoto);

  await field.getByRole("button", { name: "Retirer la photo" }).click();
  await expect(field.getByText("Photo retirée.")).toBeVisible();
  await expect(field.getByRole("img")).toHaveCount(0);

  await publicProfile.reload();
  await expect(
    publicProfile.getByRole("heading", { level: 1 }).first(),
  ).toBeVisible({ timeout: 30_000 });
  await expect(publicPhoto).toHaveCount(0);
  await visitor.close();
});
