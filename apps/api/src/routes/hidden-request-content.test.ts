/** Nobody reads a request that is deleted or held by moderation through another route (Docs/product/help-requests.md). */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import type {
  CreateHelpRequestResponse,
  MyHelpRequestsResponse,
  ToggleBookmarkResponse,
  ToggleLikeResponse,
} from "@allaboard/types";
import { bookmarks, helpRequests, likes } from "../db/schema";
import { openMissionWorld, type MissionWorld, type User } from "../test/missions-harness";

const SECRET = "the-password-i-pasted";
const HIDDEN = {
  deleted: { deletedAt: new Date() },
  "held by moderation": { flaggedForModeration: true },
};

describe.skipIf(!process.env.DATABASE_URL)("content of a hidden request (database)", () => {
  let world: MissionWorld;
  let bob: User;
  let alice: User;
  let carol: User;
  let admin: User;
  const requestIds: string[] = [];

  beforeAll(async () => {
    world = await openMissionWorld();
    bob = await world.user("bob");
    alice = await world.user("alice");
    carol = await world.user("carol");
    admin = await world.user("admin", "admin");
  }, 60_000);
  afterAll(async () => {
    if (!world) return;
    if (requestIds.length > 0) {
      await world.db.delete(helpRequests).where(inArray(helpRequests.id, requestIds));
    }
    await world.close();
  });

  async function ask() {
    const { item } = await world.ok<CreateHelpRequestResponse>(
      world.call(bob, "POST", "/help-requests", {
        title: `${SECRET} ${randomUUID()}`,
        body: SECRET,
        codeSnippet: SECRET,
      }),
    );
    requestIds.push(item.id);
    return item.id;
  }
  const change = (id: string, values: Partial<typeof helpRequests.$inferInsert>) =>
    world.db.update(helpRequests).set(values).where(eq(helpRequests.id, id));
  const toggle = (viewer: User, id: string, what: "likes" | "bookmarks") =>
    world.call(viewer, "POST", `/help-requests/${id}/${what}`);
  const bookmarked = async (viewer: User) =>
    (await world.ok<MyHelpRequestsResponse>(world.call(viewer, "GET", "/me/bookmarks"))).items.map(
      (item) => item.id,
    );
  const write = (viewer: User, recipient: User, helpRequestId: string) =>
    world.call(viewer, "POST", "/conversations", { recipientId: recipient.id, helpRequestId });

  it.each(Object.entries(HIDDEN))("a like or a bookmark does not open one that is %s", async (_, hidden) => {
    const id = await ask();
    await change(id, hidden);
    for (const viewer of [alice, bob, admin]) {
      for (const what of ["likes", "bookmarks"] as const) {
        await world.refused(toggle(viewer, id, what), 404, "not_found");
      }
    }
    // Nothing was written either.
    expect(await world.db.select().from(likes).where(eq(likes.helpRequestId, id))).toEqual([]);
    expect(await world.db.select().from(bookmarks).where(eq(bookmarks.helpRequestId, id))).toEqual([]);
    const [row] = await world.db.select().from(helpRequests).where(eq(helpRequests.id, id));
    expect([row!.likesCount, row!.bookmarksCount]).toEqual([0, 0]);
  });

  it("leaves the bookmarks while it is hidden, and comes back once approved", async () => {
    const id = await ask();
    await world.ok<ToggleLikeResponse>(toggle(alice, id, "likes"));
    await world.ok<ToggleBookmarkResponse>(toggle(alice, id, "bookmarks"));
    expect(await bookmarked(alice)).toContain(id);
    await change(id, { flaggedForModeration: true });
    expect(await bookmarked(alice)).not.toContain(id);
    await change(id, { flaggedForModeration: false });
    expect(await bookmarked(alice)).toContain(id);
    // Alice takes both back.
    expect((await world.ok<ToggleLikeResponse>(toggle(alice, id, "likes"))).liked).toBe(false);
    expect((await world.ok<ToggleBookmarkResponse>(toggle(alice, id, "bookmarks"))).bookmarked).toBe(false);
    await change(id, { deletedAt: new Date() });
    expect(await bookmarked(alice)).not.toContain(id);
  });

  it.each(Object.entries(HIDDEN))("a conversation does not give the title of one that is %s", async (_, hidden) => {
    const id = await ask();
    await change(id, hidden);
    const res = await write(alice, carol, id);
    expect(res.payload).not.toContain(SECRET);
    expect([res.statusCode, JSON.parse(res.payload)]).toEqual([404, { error: "help_request_not_found" }]);
  });

  it("a conversation still names a request that everyone can read", async () => {
    const res = await write(alice, carol, await ask());
    expect(res.statusCode).toBeLessThan(300);
    expect(res.payload).toContain(SECRET);
  });
});
