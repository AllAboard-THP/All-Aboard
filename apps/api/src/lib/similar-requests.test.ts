/** Similar requests while typing a title (Docs/product/help-requests.md). */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import type { SimilarHelpRequestsResponse } from "@allaboard/types";
import { helpRequests, responses } from "../db/schema";
import { openMissionWorld, type MissionWorld, type User } from "../test/missions-harness";
import { SIMILAR_TITLE_MAX } from "./similar-requests";

/** Questions as members write them, those of the demo data. */
const ASKED: { title: string; tags: string[]; body: string }[] = [
  {
    title: "Problème avec React useEffect et boucle infinie",
    tags: ["react", "hooks", "useeffect"],
    body: "Mon composant re-render en boucle à cause de useEffect. Mon state se met à jour sans arrêt.",
  },
  {
    title: "J'ai cassé ma branche avec un rebase interactif",
    tags: ["git", "rebase", "reflog"],
    body: "Après un `git rebase -i`, la moitié de mes commits a disparu et je dois rendre ma PR ce soir. Panique !",
  },
  {
    title: "N+1 queries malgré `includes` dans mon index",
    tags: ["rails", "activerecord", "n+1"],
    body: "Bullet me signale toujours un N+1 sur les commentaires alors que j'ai mis `includes(:comments)`.",
  },
  {
    title: "Export CSV de 2 Go : mon process Node explose la mémoire",
    tags: ["nodejs", "streams", "performance"],
    body: "Je lis la table Postgres et j'écris un CSV, mais la RAM monte jusqu'au crash.",
  },
  {
    title: "Inférer un type TypeScript depuis un schéma Zod",
    tags: ["typescript", "zod", "monorepo"],
    body: "Je duplique mes types et mes schémas Zod. Il y a moyen d'avoir une seule source de vérité ?",
  },
  {
    title: "Mon flexbox ne centre pas verticalement sur mobile",
    tags: ["css", "flexbox", "responsive"],
    body: "J'essaie de centrer un élément verticalement avec flexbox mais ça marche sur desktop et pas sur mobile.",
  },
  {
    title: "Configurer HTTPS avec Nginx et Let's Encrypt sur VPS",
    tags: ["nginx", "https", "letsencrypt"],
    body: "Certbot plante avec une erreur de port 80 sur mon VPS Ubuntu.",
  },
  {
    title: "Optimiser une requête SQL avec plusieurs jointures",
    tags: ["sql", "index", "performance"],
    body: "Ma requête avec 3 JOIN est très lente sur 500k lignes. EXPLAIN ANALYZE montre toujours un sequential scan.",
  },
  {
    title: "Les requêtes préparées suffisent-elles contre l'injection SQL ?",
    tags: ["sql-injection", "owasp", "audit"],
    body: "J'utilise des placeholders partout, mais un audit m'a signalé un ORDER BY dynamique.",
  },
  {
    title: "XSS stocké vs réfléchi — quelle différence concrète ?",
    tags: ["xss", "owasp", "ctf"],
    body: "Je prépare un CTF et je ne comprends pas bien la différence en termes d'exploitation.",
  },
];
/** A title written another way, and how the one it should find starts. */
const CLOSE: [typed: string, found: string][] = [
  ["useEffect tourne en boucle", "Problème avec React"],
  ["React.useEffect() boucle", "Problème avec React"],
  ["mon composant react re-render sans arrêt useEffect", "Problème avec React"],
  ["J'ai perdu mes commits après un rebase", "J'ai cassé ma branche"],
  ["rebase interactif rate, comment recuperer ma branche", "J'ai cassé ma branche"],
  ["Trop de requêtes N+1 avec includes en Rails", "N+1 queries"],
  ["exporter un enorme fichier csv avec node", "Export CSV"],
  ["zod infer typescript", "Inférer un type"],
  ["flexbox centrage vertical mobile", "Mon flexbox"],
  ["certificat HTTPS Let's Encrypt avec nginx", "Configurer HTTPS"],
  ["Ma requête SQL est lente avec des jointures", "Optimiser une requête SQL"],
  ["injection sql et requetes preparees", "Les requêtes préparées"],
  ["XSS stored vs reflected", "XSS stocké"],
];
/** Nothing to do with them, too short, or only common words. */
const FAR = [
  "Erreur 404 sur mon API Express",
  "Problème avec mon code",
  "j'ai besoin d'aide",
  "Tests unitaires avec Jest et React",
  "Variable undefined dans une boucle for",
  "Trier un tableau en JavaScript",
  "react",
  "a",
  "==",
  "",
  "'; drop table users; --",
  "\\ % _ | & ! ( ) :* <->",
];

describe.skipIf(!process.env.DATABASE_URL)("similar requests (database)", () => {
  let world: MissionWorld;
  let bob: User;
  let alice: User;
  /** Two words that no other test file writes. */
  const one = `zorglub${randomUUID().slice(0, 6)}`;
  const two = `bulgroz${randomUUID().slice(0, 6)}`;
  const ids: string[] = [];

  beforeAll(async () => {
    world = await openMissionWorld();
    bob = await world.user("bob");
    alice = await world.user("alice");
    for (const { title, ...rest } of ASKED) await ask(title, rest);
  }, 60_000);
  afterAll(async () => {
    if (!world) return;
    if (ids.length > 0) await world.db.delete(helpRequests).where(inArray(helpRequests.id, ids));
    await world.close();
  });

  /** Tagged with the first word, which makes it a subject. */
  async function ask(title: string, values: Partial<typeof helpRequests.$inferInsert> = {}) {
    const [row] = await world.db
      .insert(helpRequests)
      .values({ title, authorId: bob.id, tags: [one], ...values })
      .returning({ id: helpRequests.id });
    ids.push(row!.id);
    return row!.id;
  }
  const similar = async (title: string) =>
    (
      await world.ok<SimilarHelpRequestsResponse>(
        world.call(null, "GET", `/help-requests/similar?title=${encodeURIComponent(title)}`),
      )
    ).items;
  const found = async (title: string) => (await similar(title)).map((item) => item.id);

  // Other test files write in the same database: only the requests above count.
  const mine = async (title: string) => (await similar(title)).filter((item) => ids.includes(item.id));

  it("finds the request behind another wording, first", async () => {
    for (const [typed, start] of CLOSE) {
      const [first] = await mine(typed);
      expect([typed, first?.title.startsWith(start) ?? null]).toEqual([typed, true]);
    }
  });

  it("finds nothing for an unrelated, short or common title", async () => {
    for (const title of FAR) expect([title, await mine(title)]).toEqual([title, []]);
  });

  it("puts the solutions first, and shows the reply that helped", async () => {
    const title = `${one} ${two}`;
    const open = await ask(`${title} exact`);
    const solved = await ask(`${title} solved`, { status: "resolved" });
    const helped = await ask(`Another ${one}`, { status: "resolved", body: `With ${two} too.`, responsesCount: 2 });
    const [reply] = await world.db
      .insert(responses)
      .values({
        helpRequestId: helped,
        authorId: alice.id,
        body: `Clear the cache.\n\n\`\`\`js\nsecret();\n\`\`\`\n\n${"Then build again. ".repeat(20)}`,
        codeSnippet: "clear();",
      })
      .returning({ id: responses.id });
    await world.db.update(helpRequests).set({ helpfulResponseId: reply!.id }).where(eq(helpRequests.id, helped));

    const items = await similar(title);
    expect(items.map((item) => item.id)).toEqual([helped, solved, open]);
    expect(items[0]).toMatchObject({
      status: "resolved",
      responsesCount: 2,
      helpful: { authorName: `alice ${world.run}`, hasCode: true },
    });
    expect(items[0]!.helpful!.excerpt).toMatch(/^Clear the cache\. Then build again\..*…$/);
    expect(items[1]).not.toHaveProperty("helpful");

    // Held by moderation: the request stays, its reply does not show.
    await world.db.update(responses).set({ flaggedForModeration: true }).where(eq(responses.id, reply!.id));
    const hidden = (await similar(title)).find((item) => item.id === helped);
    expect(hidden).not.toHaveProperty("helpful");
  });

  it("shows three at most, and none that cannot be opened", async () => {
    const [word, other] = [`${one}limit`, `${two}limit`];
    for (let i = 0; i < 4; i += 1) await ask(`${word} ${other} ${i}`, { tags: [word] });
    await ask(`${word} ${other} hidden`, { flaggedForModeration: true });
    await ask(`${word} ${other} deleted`, { deletedAt: new Date() });
    const items = await similar(`${word} ${other}`);
    expect(items).toHaveLength(3);
    expect(items.every((item) => / \d$/.test(item.title))).toBe(true);
  });

  it("counts a tag and the description, but one word is not enough", async () => {
    const [word, tag, far] = [`${one}tag`, `${two}tag`, `${two}body`];
    const id = await ask(`${word} in the title`, { tags: [`Écran ${tag.toUpperCase()}`], body: `And ${far}.` });
    expect(await found(`${word} ${tag}`)).toEqual([id]);
    expect(await found(`${word} ecrans`)).toEqual([id]);
    expect(await found(`${tag} ${word} ${far}`)).toEqual([id]);
    expect(await found(word)).toEqual([]);
    // Nothing of it in the title.
    expect(await found(`${tag} ${far} something completely unrelated`)).toEqual([]);
  });

  it("needs a subject in common, not only the sentence around it", async () => {
    const subject = `${two}subject`;
    const about = (what: string) => `Mon ${what} affiche une page blanche`;
    // No tag anywhere: nothing says which word is the subject.
    const id = await ask(about(subject), { tags: [] });
    expect(await found(about(`${one}other`))).toEqual([]);
    expect(await found(`Page blanche dans ${subject}`)).toEqual([]);
    // Its description comes back to it.
    await world.db
      .update(helpRequests)
      .set({ body: `Voici ma configuration de ${subject}.` })
      .where(eq(helpRequests.id, id));
    expect(await found(about(`${one}other`))).toEqual([]);
    expect(await found(`Page blanche dans ${subject}`)).toEqual([id]);
    // Or another request carries it as a tag.
    await world.db.update(helpRequests).set({ body: "" }).where(eq(helpRequests.id, id));
    await ask("Something else", { tags: [subject] });
    expect(await found(about(`${one}other`))).toEqual([]);
    expect(await found(`Page blanche dans ${subject}`)).toEqual([id]);
  });

  it("follows an edit of the title, and refuses what is not a title", async () => {
    const id = await ask(`${one}edit before`, { tags: [`${one}edit`] });
    await world.db.update(helpRequests).set({ title: `${one}edit ${two}edit` }).where(eq(helpRequests.id, id));
    expect(await found(`${two}edit ${one}edit`)).toEqual([id]);
    await world.refused(world.call(null, "GET", "/help-requests/similar"), 400, "invalid_query");
    await world.refused(
      world.call(null, "GET", `/help-requests/similar?title=${"x".repeat(SIMILAR_TITLE_MAX + 1)}`),
      400,
      "invalid_query",
    );
  });
});
