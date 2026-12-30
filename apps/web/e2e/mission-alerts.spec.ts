import { test, expect, type APIRequestContext } from "@playwright/test";

const password = process.env.MVP_LOGIN_PASSWORD ?? "ci-test-login-password";

type Skill = { id: string; slug: string; label: string };

/** Docs/product/missions.md, slice 8. */
test("a member hears about a new mission, and it stays marked while the page is open", async ({
  browser,
}) => {
  const member = await browser.newPage();
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const joined = await member.request.post("/api/auth/register", {
    data: { email: `e2e-${stamp}@test.local`, password, fullName: "Nina E2E", acceptCgu: true },
  });
  expect(joined.ok()).toBeTruthy();
  const mentor = await browser.newPage();
  const login = await mentor.request.post("/api/auth/login", {
    data: { email: "alice@dev.local", password },
  });
  expect(login.ok()).toBeTruthy();
  const { items } = (await (await mentor.request.get("/api/skills")).json()) as { items: Skill[] };
  const skill = items.find((one) => one.slug === "react") ?? items[0]!;

  await member.goto(`/missions?skill=${skill.slug}`);
  await member.getByTestId("mission-alert-on").click({ timeout: 30_000 });
  await expect(member.getByTestId("mission-alert-off")).toBeVisible();

  const title = `Mission E2E alerte ${stamp}`;
  const publish = (request: APIRequestContext) =>
    request.post("/api/missions", {
      data: { kind: "freelance", title, description: "Un écran à refaire.", skillIds: [skill.id] },
    });
  expect((await publish(mentor.request)).status()).toBe(201);

  const seen = member.waitForResponse((res) => res.url().endsWith("/api/me/mission-alerts/seen"));
  await member.goto("/missions");
  const card = member.getByTestId("mission-card").filter({ hasText: title });
  await expect(card.getByTestId("mission-new")).toBeVisible({ timeout: 30_000 });
  // The visit empties the count of the sidebar. The label must outlive the refresh.
  expect((await seen).status()).toBe(204);
  await expect(member.getByRole("link", { name: "Missions", exact: true }).first()).toBeVisible({
    timeout: 15_000,
  });
  await expect(card.getByTestId("mission-new")).toBeVisible();
  await member.reload();
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card.getByTestId("mission-new")).toHaveCount(0);

  await member.close();
  await mentor.close();
});
