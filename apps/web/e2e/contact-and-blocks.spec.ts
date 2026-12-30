import { test, expect, type Browser, type Page } from "@playwright/test";

const password = process.env.MVP_LOGIN_PASSWORD ?? "ci-test-login-password";

type Member = { page: Page; id: string; name: string };

/** A new member, signed in on a page of their own. */
async function newMember(browser: Browser, name: string): Promise<Member> {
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

/** Docs/product/connections.md, slice 2. */
test.describe("contact setting and blocks", () => {
  test("a member stops first messages, and their profile says so", async ({ browser }) => {
    const gina = await newMember(browser, "Gina");
    const hugo = await newMember(browser, "Hugo");

    await gina.page.goto("/profile");
    await gina.page.getByTestId("contact-policy-nobody").check({ timeout: 30_000 });
    const form = gina.page.getByTestId("contact-policy-form");
    await form.getByRole("button").click();
    await expect(form.getByRole("status")).toBeVisible();
    await gina.page.reload();
    await expect(gina.page.getByTestId("contact-policy-nobody")).toBeChecked({ timeout: 30_000 });

    await hugo.page.goto(`/users/${gina.id}`);
    await expect(hugo.page.getByTestId("member-contact-notice")).toContainText(gina.name, {
      timeout: 30_000,
    });
    await expect(hugo.page.getByTestId("start-conversation-button")).toHaveCount(0);

    // She can still write first, and he can answer.
    await gina.page.goto(`/users/${hugo.id}`);
    await gina.page.getByTestId("start-conversation-button").click({ timeout: 30_000 });
    await gina.page.getByTestId("chat-message-input").fill("Bonjour Hugo", { timeout: 30_000 });
    await gina.page.getByTestId("chat-send-button").click();
    await expect(gina.page.getByTestId("chat-request-waiting")).toBeVisible();
    await hugo.page.reload();
    await expect(hugo.page.getByTestId("start-conversation-button")).toBeVisible({ timeout: 30_000 });

    await gina.page.close();
    await hugo.page.close();
  });

  test("a member blocks someone from their profile, then unblocks them from the list", async ({
    browser,
  }) => {
    const ivan = await newMember(browser, "Ivan");
    const judy = await newMember(browser, "Judy");
    const opened = await ivan.page.request.post("/api/conversations", {
      data: { recipientId: judy.id },
    });
    const { item } = (await opened.json()) as { item: { id: string } };
    const sent = await ivan.page.request.post(`/api/conversations/${item.id}/messages`, {
      data: { body: "Regarde mon site" },
    });
    expect(sent.status()).toBe(201);

    // Judy never opens the conversation.
    await judy.page.goto(`/users/${ivan.id}`);
    await judy.page.getByTestId("chat-conversation-menu").click({ timeout: 30_000 });
    await expect(judy.page.getByTestId("chat-report-person")).toBeVisible();
    judy.page.once("dialog", (dialog) => void dialog.accept());
    await judy.page.getByTestId("chat-block").click();
    await expect(judy.page.getByTestId("member-unblock")).toBeVisible({ timeout: 15_000 });
    await expect(judy.page.getByTestId("start-conversation-button")).toHaveCount(0);

    // Ivan is not told that he was blocked, only that he cannot write.
    await ivan.page.goto(`/users/${judy.id}`);
    await expect(ivan.page.getByTestId("member-contact-notice")).toBeVisible({ timeout: 30_000 });
    await expect(ivan.page.getByTestId("member-unblock")).toHaveCount(0);
    await expect(ivan.page.getByTestId("start-conversation-button")).toHaveCount(0);

    // The request left Judy's tab.
    await judy.page.goto("/messages");
    await expect(judy.page.getByTestId("messages-inbox")).toBeVisible({ timeout: 30_000 });
    await expect(judy.page.getByTestId("messages-requests-count")).toHaveCount(0);

    await judy.page.goto("/profile");
    const row = judy.page.getByTestId("blocked-member").filter({ hasText: ivan.name });
    await row.getByRole("button").click({ timeout: 30_000 });
    await expect(row).toHaveCount(0, { timeout: 15_000 });

    await judy.page.goto(`/users/${ivan.id}`);
    await expect(judy.page.getByTestId("start-conversation-button")).toBeVisible({ timeout: 30_000 });
    await ivan.page.close();
    await judy.page.close();
  });
});
