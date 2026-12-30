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

/** In the sidebar, with its count. */
const crewEntry = (page: Page) => page.getByRole("link", { name: /^Équipage/ });

/** Docs/product/connections.md, slice 3. */
test.describe("connections between members", () => {
  test("a member asks from a profile, the other accepts on /crew, and they write freely", async ({
    browser,
  }) => {
    const kate = await newMember(browser, "Kate");
    const liam = await newMember(browser, "Liam");

    await liam.page.goto("/crew");
    await expect(liam.page.getByTestId("crew-empty")).toBeVisible({ timeout: 30_000 });

    await kate.page.goto(`/users/${liam.id}`);
    await kate.page.getByTestId("connection-request-open").click({ timeout: 30_000 });
    const send = kate.page.getByTestId("connection-request-send");
    await expect(send).toBeDisabled();
    await kate.page.locator("#connection-note").fill("On s’est croisés au hackathon de Lyon.");
    await send.click();
    const line = kate.page.getByTestId("member-connection");
    await expect(line).toHaveAttribute("data-state", "outgoing", { timeout: 15_000 });

    // Live for Liam, who has the page open: the request, and a count in the sidebar.
    const request = liam.page.getByTestId("crew-received").filter({ hasText: kate.name });
    await expect(request).toContainText("hackathon de Lyon", { timeout: 15_000 });
    await expect(crewEntry(liam.page)).toContainText("1");
    await request.getByTestId("connection-accept").click();
    await expect(
      liam.page.getByTestId("crew-member").filter({ hasText: kate.name }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(liam.page.getByTestId("crew-received")).toHaveCount(0);

    await expect(crewEntry(kate.page)).toContainText("1", { timeout: 15_000 });
    await kate.page.goto("/crew");
    const row = kate.page.getByTestId("crew-member").filter({ hasText: liam.name });
    await expect(row.getByTestId("crew-unseen")).toBeVisible({ timeout: 30_000 });
    await expect(crewEntry(kate.page)).toHaveText("Équipage", { timeout: 15_000 });

    // Her note opened the conversation: no request, no limit.
    await row.getByTestId("start-conversation-button").click();
    await expect(
      kate.page.getByTestId("chat-message").filter({ hasText: "hackathon de Lyon" }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(kate.page.getByTestId("chat-request-note")).toHaveCount(0);
    await expect(kate.page.getByTestId("chat-record-microphone")).toBeVisible();

    await kate.page.close();
    await liam.page.close();
  });

  test("an ignored request stays silent, can be accepted from the profile, and undone", async ({
    browser,
  }) => {
    const mona = await newMember(browser, "Mona");
    const noah = await newMember(browser, "Noah");
    const sent = await mona.page.request.post(`/api/users/${noah.id}/connection`, {
      data: { note: "Je cherche des gens pour apprendre Rust." },
    });
    expect(sent.status()).toBe(201);

    await noah.page.goto("/crew");
    await noah.page.getByTestId("connection-ignore").click({ timeout: 30_000 });
    await expect(noah.page.getByTestId("crew-received")).toHaveCount(0, { timeout: 15_000 });

    await mona.page.goto("/crew");
    await expect(
      mona.page.getByTestId("crew-sent").filter({ hasText: noah.name }),
    ).toContainText("En attente", { timeout: 30_000 });

    await noah.page.goto(`/users/${mona.id}`);
    const line = noah.page.getByTestId("member-connection");
    await expect(line).toHaveAttribute("data-state", "incoming", { timeout: 30_000 });
    await line.getByTestId("connection-accept").click();
    await expect(line).toHaveAttribute("data-state", "connected", { timeout: 15_000 });

    await noah.page.getByTestId("chat-conversation-menu").click();
    noah.page.once("dialog", (dialog) => void dialog.accept());
    await noah.page.getByTestId("connection-remove").click();
    await expect(line).toHaveAttribute("data-state", "none", { timeout: 15_000 });

    await mona.page.reload();
    await expect(mona.page.getByTestId("crew-empty")).toBeVisible({ timeout: 30_000 });
    await mona.page.close();
    await noah.page.close();
  });
});
