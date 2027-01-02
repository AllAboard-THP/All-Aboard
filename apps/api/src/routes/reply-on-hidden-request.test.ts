/** No reply to a request that is deleted or held by moderation (Docs/product/help-requests.md). */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import type {
  CreateHelpRequestResponse,
  CreateResponseResponse,
  HelpRequestDetailResponse,
} from "@allaboard/types";
import { helpRequests, responses } from "../db/schema";
import { openMissionWorld, type MissionWorld, type User } from "../test/missions-harness";

describe.skipIf(!process.env.DATABASE_URL)("replies to a hidden request (database)", () => {
  let world: MissionWorld;
  let bob: User;
  let alice: User;
  let admin: User;
  const requestIds: string[] = [];

  beforeAll(async () => {
    world = await openMissionWorld();
    bob = await world.user("bob");
    alice = await world.user("alice");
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
        title: `Endless useEffect ${randomUUID()}`,
        body: "It never stops.",
      }),
    );
    requestIds.push(item.id);
    return item.id;
  }
  const change = (id: string, values: Partial<typeof helpRequests.$inferInsert>) =>
    world.db.update(helpRequests).set(values).where(eq(helpRequests.id, id));
  const reply = (author: User | null, id: string) =>
    world.call(author, "POST", `/help-requests/${id}/responses`, { body: "Memoize the callback." });
  /** Replies saved, and the count that the lists show. */
  async function saved(id: string) {
    const rows = await world.db.select().from(responses).where(eq(responses.helpRequestId, id));
    const [request] = await world.db.select().from(helpRequests).where(eq(helpRequests.id, id));
    return [rows.length, request!.responsesCount];
  }

  it("refuses everyone once the request is deleted", async () => {
    const id = await ask();
    await world.ok<CreateResponseResponse>(reply(alice, id));
    await world.ok(world.call(bob, "DELETE", `/help-requests/${id}`));
    for (const author of [alice, bob, admin]) {
      await world.refused(reply(author, id), 404, "not_found");
    }
    expect(await saved(id)).toEqual([1, 1]);
  });

  it("refuses everyone while moderation holds the request, and opens again after", async () => {
    const id = await ask();
    await change(id, { flaggedForModeration: true });
    for (const author of [alice, bob, admin]) {
      await world.refused(reply(author, id), 404, "not_found");
    }
    expect(await saved(id)).toEqual([0, 0]);

    await change(id, { flaggedForModeration: false });
    await world.ok<CreateResponseResponse>(reply(alice, id));
    const detail = await world.ok<HelpRequestDetailResponse>(
      world.call(null, "GET", `/help-requests/${id}`),
    );
    expect(detail.responses).toHaveLength(1);
  });

  it("keeps the other refusals, and a resolved request open to replies", async () => {
    const id = await ask();
    expect((await reply(null, id)).statusCode).toBe(401);
    await world.refused(reply(alice, randomUUID()), 404, "not_found");
    await world.refused(reply(alice, "not-an-id"), 404, "not_found");
    await change(id, { status: "resolved" });
    await world.ok<CreateResponseResponse>(reply(alice, id));
    expect(await saved(id)).toEqual([1, 1]);
  });
});
