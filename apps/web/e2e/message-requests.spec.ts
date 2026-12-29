import { test, expect, type Browser, type Page } from "@playwright/test";

const password = process.env.MVP_LOGIN_PASSWORD ?? "ci-test-login-password";

/** A new member, signed in on a page of their own. */
async function newMember(browser: Browser, name: string): Promise<{ page: Page; id: string; name: string }> {
  const page = await browser.newPage();
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const fullName = `${name} ${stamp.slice(-6)}`;
  const res = await page.request.post("/api/auth/register", {
    data: { email: `e2e-${stamp}@test.local`, password, fullName, acceptCgu: true },
  });
  expect(res.ok()).toBeTruthy();
  const { userId } = (await res.json()) as { userId: string };
  return { page, id: userId, name: fullName };
}

async function sendFromComposer(page: Page, body: string) {
  await page.getByTestId("chat-message-input").fill(body);
  const sent = page.waitForResponse(
    (res) => res.request().method() === "POST" && res.url().endsWith("/messages"),
  );
  await page.getByTestId("chat-send-button").click();
  expect((await sent).status()).toBe(201);
}

/** Docs/product/connections.md, slice 1. */
test.describe("message requests", () => {
  test("a stranger waits for an answer, then both write freely", async ({ browser }) => {
    const carol = await newMember(browser, "Carol");
    const dave = await newMember(browser, "Dave");

    // Carol opens Dave's profile and writes: text only, once.
    await carol.page.goto(`/users/${dave.id}`);
    await carol.page.getByTestId("start-conversation-button").click();
    await expect(carol.page.getByTestId("chat-request-note")).toBeVisible({ timeout: 30_000 });
    await expect(carol.page.getByTestId("chat-record-microphone")).toHaveCount(0);

    // Dave does not see an empty conversation.
    await dave.page.goto("/messages");
    await expect(dave.page.getByTestId("messages-inbox")).toBeVisible({ timeout: 30_000 });
    await expect(dave.page.getByTestId("messages-requests-count")).toHaveCount(0);

    await sendFromComposer(carol.page, "Bonjour Dave, une question sur Rails ?");
    await expect(carol.page.getByTestId("chat-request-waiting")).toBeVisible();
    await expect(carol.page.getByTestId("chat-message-input")).toHaveCount(0);

    // Live for Dave: a count on the tab, nothing among his conversations.
    await expect(dave.page.getByTestId("messages-requests-count")).toHaveText("1", {
      timeout: 15_000,
    });
    await expect(dave.page.getByTestId("messages-inbox-item")).toHaveCount(0);
    await dave.page.getByTestId("messages-tab-requests").click();
    await dave.page.getByTestId("messages-inbox-item").filter({ hasText: carol.name }).click();
    await expect(dave.page.getByTestId("chat-request-panel")).toBeVisible({ timeout: 30_000 });
    // Carol is not told that he read it.
    await expect(carol.page.getByTestId("chat-message-seen")).toHaveCount(0);

    await dave.page.getByTestId("chat-request-accept").click();
    await expect(dave.page.getByTestId("chat-request-panel")).toHaveCount(0);
    await expect(dave.page.getByTestId("messages-tab-inbox")).toHaveAttribute("data-state", "active");

    // Carol gets her composer back without reloading, recordings included.
    await expect(carol.page.getByTestId("chat-message-input")).toBeVisible({ timeout: 15_000 });
    await expect(carol.page.getByTestId("chat-record-microphone")).toBeVisible();
    await sendFromComposer(carol.page, "Merci !");
    await expect(dave.page.getByTestId("chat-message").filter({ hasText: "Merci !" })).toBeVisible({
      timeout: 15_000,
    });
    await carol.page.close();
    await dave.page.close();
  });

  test("an ignored request stays silent for its sender, and can be found again", async ({
    browser,
  }) => {
    const erin = await newMember(browser, "Erin");
    const frank = await newMember(browser, "Frank");
    const opened = await erin.page.request.post("/api/conversations", {
      data: { recipientId: frank.id },
    });
    const { item } = (await opened.json()) as { item: { id: string } };
    const sent = await erin.page.request.post(`/api/conversations/${item.id}/messages`, {
      data: { body: "Regarde mon site" },
    });
    expect(sent.status()).toBe(201);

    await frank.page.goto(`/messages/${item.id}`);
    await frank.page.getByTestId("chat-request-ignore").click({ timeout: 30_000 });
    await expect(frank.page).toHaveURL(/\/messages$/, { timeout: 30_000 });
    await frank.page.getByTestId("messages-tab-requests").click();
    await expect(frank.page.getByTestId("messages-inbox-item")).toHaveCount(0);

    await erin.page.goto(`/messages/${item.id}`);
    await expect(erin.page.getByTestId("chat-request-waiting")).toBeVisible({ timeout: 30_000 });

    await frank.page.getByTestId("messages-ignored-toggle").click();
    await frank.page.getByTestId("messages-inbox-item").filter({ hasText: erin.name }).click();
    await frank.page.getByTestId("chat-request-accept").click({ timeout: 30_000 });
    await expect(erin.page.getByTestId("chat-message-input")).toBeVisible({ timeout: 15_000 });
    await erin.page.close();
    await frank.page.close();
  });
});
