import { test, expect, type Browser, type Page } from "@playwright/test";

const password = process.env.MVP_LOGIN_PASSWORD ?? "ci-test-login-password";

type Member = { page: Page; id: string; name: string };

/**
 * A new member, signed in on a page of their own. Without `searchable`, the
 * account is like those opened before the search: the app asks.
 */
async function newMember(browser: Browser, name: string, searchable?: true): Promise<Member> {
  const page = await browser.newPage();
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const fullName = `${name} ${stamp.slice(-6)}`;
  const res = await page.request.post("/api/auth/register", {
    data: { email: `e2e-${stamp}@test.local`, password, fullName, acceptCgu: true, searchable },
  });
  expect(res.ok()).toBeTruthy();
  const { userId } = (await res.json()) as { userId: string };
  return { page, id: userId, name: fullName };
}

async function search(page: Page, name: string) {
  await page.getByLabel("Nom du membre à trouver").fill(name);
  await page.getByLabel("Nom du membre à trouver").press("Enter");
  await expect(page).toHaveURL(
    (url) => url.pathname.endsWith("/members") && url.searchParams.get("q") === name,
  );
}

const results = (page: Page) => page.getByTestId("members-result");
const question = (page: Page) => page.getByTestId("searchable-question");

/** Docs/product/member-search.md. */
test.describe("member search", () => {
  test("someone who agrees is found by name, then joins the crew", async ({ browser }) => {
    test.setTimeout(120_000);
    const bob = await newMember(browser, "Bob", true);
    const zoe = await newMember(browser, "Zoé", undefined);
    // Typed without the accent, last name first.
    const typed = zoe.name.split(" ").reverse().join(" ").replace("é", "e").toLowerCase();

    // Bob agreed when he signed up: nothing to ask. Zoé has not answered yet.
    await bob.page.goto("/crew");
    await expect(bob.page.getByTestId("crew-title")).toBeVisible();
    await expect(question(bob.page)).toHaveCount(0);
    await search(bob.page, typed);
    await expect(bob.page.getByTestId("members-summary")).toContainText("Aucun membre ne correspond");

    await zoe.page.goto("/feed");
    await question(zoe.page).getByRole("button", { name: "Oui, m’afficher" }).click();
    await expect(question(zoe.page)).toHaveCount(0);
    await zoe.page.reload();
    await expect(zoe.page.getByRole("link", { name: /^Équipage/ })).toBeVisible();
    await expect(question(zoe.page)).toHaveCount(0);

    await search(bob.page, typed.slice(0, -1));
    await expect(results(bob.page)).toHaveCount(1);
    await results(bob.page).getByRole("link", { name: zoe.name }).click();
    await expect(bob.page).toHaveURL(new RegExp(`/users/${zoe.id}`));
    await bob.page.getByRole("button", { name: "Ajouter à mon équipage" }).click();
    await bob.page.getByLabel("Présentez-vous").fill("On est dans la même promo, à Lyon.");
    await bob.page.getByTestId("connection-request-send").click();
    await expect(bob.page.getByTestId("member-connection")).toContainText("Demande envoyée");

    await zoe.page.goto("/crew");
    await zoe.page.getByTestId("crew-received").getByRole("button", { name: /Accepter/ }).click();
    await expect(zoe.page.getByTestId("crew-list")).toContainText(bob.name);

    // "Back" keeps the search, and the result now says where they stand.
    await bob.page.goBack();
    await expect(bob.page.getByLabel("Nom du membre à trouver")).toHaveValue(typed.slice(0, -1));
    await bob.page.reload();
    await expect(results(bob.page)).toContainText("Dans votre équipage");
    await bob.page.close();
    await zoe.page.close();
  });

  test("someone who declines stays out until they change their mind", async ({ browser }) => {
    const bob = await newMember(browser, "Bob", true);
    const carol = await newMember(browser, "Carol", undefined);
    await carol.page.goto("/profile");
    await question(carol.page).getByRole("button", { name: "Non", exact: true }).click();
    await expect(question(carol.page)).toHaveCount(0);

    await bob.page.goto("/members");
    await search(bob.page, carol.name);
    await expect(bob.page.getByTestId("members-summary")).toContainText("Aucun membre ne correspond");

    const setting = carol.page.getByLabel("Apparaître dans la recherche de membres");
    await expect(setting).not.toBeChecked();
    await setting.check();
    await carol.page.getByTestId("privacy-form").getByRole("button", { name: "Enregistrer mes choix" }).click();
    await expect(carol.page.getByText("Choix enregistrés.")).toBeVisible();

    await bob.page.reload();
    await expect(results(bob.page)).toContainText(carol.name);
    await bob.page.close();
    await carol.page.close();
  });

  test("a +1 is enough to be found by skill, by someone who never met them", async ({ browser }) => {
    test.setTimeout(120_000);
    const zoe = await newMember(browser, "Zoé", true);
    const bob = await newMember(browser, "Bob", true);
    const alice = await newMember(browser, "Alice", true);
    const api = bob.page.request;

    // Zoé answers Bob's question, so he can vouch for her.
    const asked = await api.post("/api/help-requests", { data: { title: "Requêtes N+1" } });
    const requestId = ((await asked.json()) as { item: { id: string } }).item.id;
    const answered = await zoe.page.request.post(`/api/help-requests/${requestId}/responses`, {
      data: { body: "Utilise includes." },
    });
    expect(answered.ok()).toBeTruthy();

    // Before the +1, the skill and her name together find nobody.
    await alice.page.goto("/members");
    await alice.page.getByRole("button", { name: /^Filtrer par compétence/ }).click();
    await alice.page.getByRole("menuitem", { name: "Ruby on Rails" }).click();
    await expect(alice.page).toHaveURL(/\/members\?skill=/);
    await alice.page.getByLabel("Nom du membre à trouver").fill(zoe.name);
    await alice.page.getByLabel("Nom du membre à trouver").press("Enter");
    await expect(alice.page.getByTestId("members-summary")).toContainText(
      "Aucun membre reconnu en Ruby on Rails ne correspond à ce nom.",
    );

    await bob.page.goto(`/users/${zoe.id}#certifications`);
    await bob.page.getByTestId("certification-open").click();
    await bob.page.getByTestId("certification-skill").selectOption({ label: "Ruby on Rails" });
    await bob.page.getByTestId("certification-submit").click();
    await expect(bob.page.getByTestId("certification-group")).toContainText("Ruby on Rails");

    await alice.page.reload();
    await expect(results(alice.page)).toHaveCount(1);
    await expect(results(alice.page)).toContainText(zoe.name);
    // Without the name: she is among those vouched for, and Bob is not.
    await alice.page.getByLabel("Nom du membre à trouver").fill("");
    await alice.page.getByLabel("Nom du membre à trouver").press("Enter");
    await expect(alice.page.getByTestId("members-skill-hint")).toContainText("ce n’est pas un classement");
    await expect(alice.page.getByTestId("members-results")).not.toContainText(bob.name);
    await zoe.page.close();
    await bob.page.close();
    await alice.page.close();
  });
});
