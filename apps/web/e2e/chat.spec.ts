import { test, expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";

const loginPassword =
  process.env.MVP_LOGIN_PASSWORD ?? "ci-test-login-password";

async function login(
  page: import("@playwright/test").Page,
  email: string,
) {
  const res = await page.request.post("/api/auth/login", {
    data: { email, password: loginPassword },
  });
  expect(res.ok()).toBeTruthy();
}

async function fetchUserId(
  page: import("@playwright/test").Page,
  email: string,
): Promise<string> {
  await login(page, email);
  const meRes = await page.request.get("/api/auth/me");
  expect(meRes.ok()).toBeTruthy();
  const me = (await meRes.json()) as { userId: string };
  return me.userId;
}

/**
 * Bob's conversation with Alice, whom she has already accepted: without that, his
 * first message would wait as a request (e2e/message-requests.spec.ts).
 */
async function bobWritesTo(request: APIRequestContext, aliceId: string): Promise<string> {
  const as = async (email: string) =>
    expect(
      (await request.post("/api/auth/login", { data: { email, password: loginPassword } })).ok(),
    ).toBeTruthy();
  await as("bob@dev.local");
  const opened = await request.post("/api/conversations", { data: { recipientId: aliceId } });
  expect(opened.ok()).toBeTruthy();
  const { item } = (await opened.json()) as { item: { id: string } };
  await as("alice@dev.local");
  const accepted = await request.patch(`/api/conversations/${item.id}/request`, {
    data: { status: "accepted" },
  });
  // 409: an earlier test accepted it.
  expect([200, 409]).toContain(accepted.status());
  await as("bob@dev.local");
  return item.id;
}

test.describe("chat — inbox et thread REST", () => {
  test("bob envoie un message et alice voit le badge non lu", async ({
    page,
  }) => {
    const aliceId = await fetchUserId(page, "alice@dev.local");
    const conv = { item: { id: await bobWritesTo(page.request, aliceId) } };

    const messageBody = `Message E2E chat ${Date.now()}`;
    await page.goto(`/messages/${conv.item.id}`);
    await expect(page.getByTestId("chat-thread")).toBeVisible({
      timeout: 30_000,
    });

    await page.getByTestId("chat-message-input").fill(messageBody);
    // The message shows before it is sent, and leaving the page can cancel it.
    const sent = page.waitForResponse(
      (res) => res.request().method() === "POST" && res.url().endsWith("/messages"),
    );
    await page.getByTestId("chat-send-button").click();
    await expect(page.getByText(messageBody)).toBeVisible({ timeout: 15_000 });
    expect((await sent).ok()).toBeTruthy();

    await login(page, "alice@dev.local");
    await page.goto("/messages");
    await expect(page.getByTestId("messages-inbox-unread")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByTestId("messages-inbox-item").first()).toBeVisible();
  });

  test("upload audio simulé : aperçu inbox et lecture dans le fil", async ({
    page,
  }) => {
    const aliceId = await fetchUserId(page, "alice@dev.local");
    const conv = { item: { id: await bobWritesTo(page.request, aliceId) } };

    const upload = await page.request.post(
      `/api/conversations/${conv.item.id}/messages`,
      {
        multipart: {
          kind: "audio",
          durationMs: "1500",
          source: "microphone",
          file: {
            name: "voice.webm",
            mimeType: "audio/webm",
            buffer: Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x00]),
          },
        },
      },
    );
    expect(upload.ok()).toBeTruthy();
    const created = (await upload.json()) as {
      item: { attachment?: { url: string } };
    };
    const audioUrl = created.item.attachment?.url;
    expect(audioUrl).toBeTruthy();

    await login(page, "alice@dev.local");
    await page.goto("/messages");
    const inboxItem = page
      .getByTestId("messages-inbox-item")
      .filter({ hasText: "Bob Dev" })
      .first();
    await expect(inboxItem).toBeVisible({ timeout: 30_000 });
    await expect(inboxItem.getByTestId("messages-inbox-preview")).toContainText(
      "Message vocal",
    );
    await expect(inboxItem.getByTestId("messages-inbox-kind")).toHaveAttribute(
      "data-kind",
      "audio",
    );

    await inboxItem.click();
    await expect(page.getByTestId("chat-thread")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.locator(`audio[src="${audioUrl}"]`)).toBeVisible({
      timeout: 15_000,
    });
  });

  test("un message audio WebSocket est affiché seulement si la pièce jointe est valide", async ({
    page,
  }) => {
    const aliceId = await fetchUserId(page, "alice@dev.local");
    const conv = { item: { id: await bobWritesTo(page.request, aliceId) } };

    await page.routeWebSocket(/\/conversations\/[^/]+\/ws/, async (ws) => {
      await new Promise((resolve) => setTimeout(resolve, 200));
      ws.send(
        JSON.stringify({
          type: "message",
          id: "ws-audio-invalid",
          kind: "audio",
          body: "audio-sans-fichier",
          userId: "peer-ws",
          userName: "Pair",
          createdAt: new Date().toISOString(),
        }),
      );
      ws.send(
        JSON.stringify({
          type: "message",
          id: "ws-audio-ok",
          kind: "audio",
          userId: "peer-ws",
          userName: "Pair",
          createdAt: new Date().toISOString(),
          attachment: {
            url: "/uploads/messages/fixture-voice.webm",
            mimeType: "audio/webm",
            sizeBytes: 5,
            durationMs: 1500,
            source: "microphone",
          },
        }),
      );
    });

    await page.goto(`/messages/${conv.item.id}`);
    await expect(page.getByTestId("chat-thread")).toBeVisible({
      timeout: 30_000,
    });
    const thread = page.getByTestId("chat-thread");
    await expect(
      thread.locator('audio[src="/uploads/messages/fixture-voice.webm"]'),
    ).toBeVisible({ timeout: 15_000 });
    await expect(thread.getByText("audio-sans-fichier")).toHaveCount(0);
  });
});

/** Holds the browser's matching requests until `release` is called. */
async function holdRequests(page: Page, url: string) {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  let markHeld = () => {};
  const held = new Promise<void>((resolve) => (markHeld = resolve));
  await page.route(url, async (route) => {
    markHeld();
    await released;
    await route.continue();
  });
  return { held, release };
}

/** Signs `page` in as Alice; Bob writes to her from a session of his own. */
async function aliceWithBobWriting(page: Page, browser: Browser) {
  const aliceId = await fetchUserId(page, "alice@dev.local");
  const bob = await browser.newPage();
  const conversationId = await bobWritesTo(bob.request, aliceId);
  return {
    conversationId,
    /** Returns the message, with its BFF path to edit or delete it as Bob. */
    async bobSends(body: string, replyToMessageId?: string) {
      const messages = `/api/conversations/${conversationId}/messages`;
      const res = await bob.request.post(messages, { data: { body, replyToMessageId } });
      expect(res.ok()).toBeTruthy();
      const { item: message } = (await res.json()) as { item: { id: string } };
      return { id: message.id, path: `${messages}/${message.id}` };
    },
    bob: bob.request,
    close: () => bob.close(),
  };
}

test.describe("chat — messages that arrive while the page connects", () => {
  test("the inbox shows a message sent before its socket opened", async ({ page, browser }) => {
    const { bobSends, close } = await aliceWithBobWriting(page, browser);
    const token = await holdRequests(page, "**/api/me/ws-token");

    await page.goto("/messages");
    await expect(page.getByTestId("messages-inbox-item").first()).toBeVisible({ timeout: 30_000 });
    await token.held;
    const body = `Before the inbox socket ${Date.now()}`;
    await bobSends(body);
    await expect(page.getByText(body)).toHaveCount(0);

    token.release();
    const item = page.getByTestId("messages-inbox-item").filter({ hasText: body });
    await expect(item).toBeVisible({ timeout: 8_000 });
    await expect(item.getByTestId("messages-inbox-unread")).toBeVisible();
    await close();
  });

  test("the inbox shows a message sent while its page was on the way", async ({
    page,
    browser,
  }) => {
    const { bobSends, close } = await aliceWithBobWriting(page, browser);
    const inboxSocket = page.waitForEvent("websocket", (ws) => ws.url().includes("/me/ws"));
    await page.goto("/feed");
    await inboxSocket;

    // The server renders the inbox, then Bob writes, then the browser gets it.
    const body = `Before the inbox page ${Date.now()}`;
    await page.route(/\/messages\?.*_rsc=/, async (route) => {
      const response = await route.fetch();
      await bobSends(body);
      await page.waitForTimeout(1_000);
      await route.fulfill({ response });
    });
    await page.locator('a[href="/messages"]').first().click();
    const item = page.getByTestId("messages-inbox-item").filter({ hasText: body });
    await expect(item).toBeVisible({ timeout: 15_000 });
    await expect(item.getByTestId("messages-inbox-unread")).toBeVisible();
    await close();
  });

  test("an open conversation shows a message sent before its socket opened", async ({
    page,
    browser,
  }) => {
    const { conversationId, bobSends, close } = await aliceWithBobWriting(page, browser);
    const token = await holdRequests(page, "**/api/conversations/*/ws-token");
    const markedRead = page.waitForResponse((res) => res.url().endsWith("/read"));

    await page.goto(`/messages/${conversationId}`);
    const thread = page.getByTestId("chat-thread");
    await expect(thread).toBeVisible({ timeout: 30_000 });
    await token.held;
    await markedRead;
    const body = `Before the thread socket ${Date.now()}`;
    await bobSends(body);
    await expect(thread.getByText(body)).toHaveCount(0);

    token.release();
    await expect(thread.getByText(body)).toHaveCount(1, { timeout: 8_000 });
    // On screen, so read: no unread count left on the conversation.
    const item = page.getByTestId("messages-inbox-item").filter({ hasText: body });
    await expect(item).toBeVisible();
    await expect(item.getByTestId("messages-inbox-unread")).toHaveCount(0);
    await close();
  });

  test("an open conversation shows what was edited or deleted before its socket opened", async ({
    page,
    browser,
  }) => {
    const { conversationId, bob, bobSends, close } = await aliceWithBobWriting(page, browser);
    const stamp = Date.now();
    const edited = await bobSends(`To edit ${stamp}`);
    const deleted = await bobSends(`To delete ${stamp}`);
    const token = await holdRequests(page, "**/api/conversations/*/ws-token");

    await page.goto(`/messages/${conversationId}`);
    const thread = page.getByTestId("chat-thread");
    await expect(thread.getByText(`To edit ${stamp}`)).toBeVisible({ timeout: 30_000 });
    await expect(thread.getByText(`To delete ${stamp}`)).toBeVisible();
    await token.held;
    const deletedBefore = await thread.getByText("Message supprimé").count();
    expect((await bob.patch(edited.path, { data: { body: `Edited ${stamp}` } })).ok()).toBeTruthy();
    expect((await bob.delete(deleted.path)).ok()).toBeTruthy();
    await expect(thread.getByText(`To delete ${stamp}`)).toBeVisible();

    token.release();
    await expect(thread.getByText(`To delete ${stamp}`)).toHaveCount(0, { timeout: 8_000 });
    await expect(thread.getByText("Message supprimé")).toHaveCount(deletedBefore + 1);
    await expect(thread.getByText(`To edit ${stamp}`)).toHaveCount(0);
    await expect(
      thread.getByTestId("chat-message").filter({ hasText: `Edited ${stamp}` }),
    ).toContainText("modifié");
    await close();
  });
});

test.describe("chat — quotes", () => {
  test("a quote follows the edit, then the deletion, of its message", async ({ page, browser }) => {
    const { conversationId, bob, bobSends, close } = await aliceWithBobWriting(page, browser);
    const stamp = Date.now();
    const quoted = await bobSends(`Quoted ${stamp}`);
    await bobSends(`Reply ${stamp}`, quoted.id);

    // Once the thread has caught up, only the socket reports changes.
    const caughtUp = page.waitForResponse((res) => res.url().endsWith(`${conversationId}/messages`));
    await page.goto(`/messages/${conversationId}`);
    const thread = page.getByTestId("chat-thread");
    const quote = thread
      .getByTestId("chat-message")
      .filter({ hasText: `Reply ${stamp}` })
      .getByTestId("chat-reply-quote");
    await expect(quote).toContainText(`Quoted ${stamp}`, { timeout: 30_000 });
    await caughtUp;

    // Alice is about to answer the same message.
    await thread
      .getByTestId("chat-message")
      .filter({ hasText: `Quoted ${stamp}`, hasNot: page.getByTestId("chat-reply-quote") })
      .getByTestId("chat-message-menu")
      .click();
    await page.getByTestId("chat-message-reply").click();
    const banner = page.getByTestId("chat-reply-banner");
    await expect(banner).toContainText(`Quoted ${stamp}`);

    const res = await bob.patch(quoted.path, { data: { body: `Corrected ${stamp}` } });
    expect(res.ok()).toBeTruthy();
    await expect(quote).toContainText(`Corrected ${stamp}`);
    await expect(banner).toContainText(`Corrected ${stamp}`);

    expect((await bob.delete(quoted.path)).ok()).toBeTruthy();
    await expect(quote).toContainText("Message supprimé");
    await expect(banner).toContainText("Message supprimé");
    await expect(page.getByTestId("chat-thread").getByText(`Corrected ${stamp}`)).toHaveCount(0);
    await close();
  });
});
