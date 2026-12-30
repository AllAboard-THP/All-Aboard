/** "This reply helped me" (Docs/product/help-requests.md). */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import type {
  AgentSummaryGenerateBody,
  CreateHelpRequestResponse,
  CreateResponseResponse,
  HelpRequestDetailResponse,
  HelpRequestPushPayload,
  UpdateHelpRequestResponse,
} from "@allaboard/types";
import type { AppDatabase } from "../db/client";
import { helpRequests, outboxEvents, pushSubscriptions, responses } from "../db/schema";
import { HELP_REQUEST_SUMMARY_REQUESTED } from "../intuition/outbox";
import { processPendingSummaryEvents } from "../services/ai-summary-worker";
import { createSummaryGenerator } from "../agent/summary";
import { resetHelpRequestPushForTests } from "../services/help-request-push";
import { setPushSenderForTests } from "../services/push";
import { openMissionWorld, type MissionWorld, type User } from "../test/missions-harness";

describe.skipIf(!process.env.DATABASE_URL)("the reply that helped (database)", () => {
  let world: MissionWorld;
  let bob: User;
  let alice: User;
  let carol: User;
  const requestIds: string[] = [];

  beforeAll(async () => {
    world = await openMissionWorld();
  }, 60_000);
  beforeEach(async () => {
    bob = await world.user("bob");
    alice = await world.user("alice");
    carol = await world.user("carol");
  });
  afterAll(async () => {
    if (!world) return;
    if (requestIds.length > 0) {
      await world.db.delete(outboxEvents).where(inArray(outboxEvents.aggregateId, requestIds));
      await world.db.delete(helpRequests).where(inArray(helpRequests.id, requestIds));
    }
    await world.close();
  });

  async function ask(tags?: string[]) {
    const { item } = await world.ok<CreateHelpRequestResponse>(
      world.call(bob, "POST", "/help-requests", {
        title: `Endless useEffect ${randomUUID()}`,
        body: "It never stops.",
        ...(tags ? { tags } : {}),
      }),
    );
    requestIds.push(item.id);
    return item.id;
  }
  const reply = async (author: User, id: string, body: string) =>
    (
      await world.ok<CreateResponseResponse>(
        world.call(author, "POST", `/help-requests/${id}/responses`, { body }),
      )
    ).item.id;
  const path = (id: string) => `/help-requests/${id}/helpful-response`;
  const choosing = (viewer: User | null, id: string, responseId: string) =>
    world.call(viewer, "PUT", path(id), { responseId });
  const choose = (id: string, responseId: string) =>
    world.ok<UpdateHelpRequestResponse>(choosing(bob, id, responseId));
  const read = (id: string, viewer: User | null = null, query = "") =>
    world.ok<HelpRequestDetailResponse>(world.call(viewer, "GET", `/help-requests/${id}${query}`));
  const helpful = (detail: HelpRequestDetailResponse) =>
    detail.responses!.filter((one) => one.helpful).map((one) => one.id);

  it("marks one reply, for everyone, and resolves the request", async () => {
    const id = await ask();
    const first = await reply(alice, id, "Memoize the callback.");
    const second = await reply(carol, id, "Drop the dependency.");
    expect((await choose(id, first)).item.status).toBe("resolved");
    let detail = await read(id);
    expect(detail.item.status).toBe("resolved");
    expect(helpful(detail)).toEqual([first]);
    expect(detail.responses!.map((one) => one.id)).toEqual([first, second]);

    await choose(id, second);
    detail = await read(id);
    expect(helpful(detail)).toEqual([second]);
  });

  it("belongs to the author of the request, admins included", async () => {
    const id = await ask();
    const theirs = await reply(alice, id, "Memoize the callback.");
    const own = await reply(bob, id, "Found it myself.");
    const elsewhere = await reply(alice, await ask(), "On another request.");
    const admin = await world.user("admin", "admin");
    for (const viewer of [alice, carol, admin]) {
      await world.refused(choosing(viewer, id, theirs), 403, "forbidden");
      await world.refused(world.call(viewer, "DELETE", path(id)), 403, "forbidden");
    }
    expect((await choosing(null, id, theirs)).statusCode).toBe(401);
    await world.refused(choosing(bob, id, own), 400, "own_response");
    await world.refused(choosing(bob, id, elsewhere), 404, "response_not_found");
    await world.refused(choosing(bob, id, randomUUID()), 404, "response_not_found");
    await world.refused(choosing(bob, id, "not-an-id"), 400, "invalid_body");
    await world.refused(choosing(bob, randomUUID(), theirs), 404, "not_found");
    expect((await read(id)).item.status).toBeUndefined();

    await world.db.update(helpRequests).set({ deletedAt: new Date() }).where(eq(helpRequests.id, id));
    await world.refused(choosing(bob, id, theirs), 404, "not_found");
  });

  it("follows the author when they change their mind", async () => {
    const id = await ask();
    const chosen = await reply(alice, id, "Memoize the callback.");
    await choose(id, chosen);
    // The mark goes, the request stays resolved. Twice changes nothing.
    await world.ok(world.call(bob, "DELETE", path(id)));
    await world.ok(world.call(bob, "DELETE", path(id)));
    let detail = await read(id);
    expect([detail.item.status, helpful(detail)]).toEqual(["resolved", []]);

    await choose(id, chosen);
    await world.ok(world.call(bob, "PATCH", `/help-requests/${id}`, { status: "open" }));
    detail = await read(id);
    expect([detail.item.status, helpful(detail)]).toEqual([undefined, []]);
    // Any other edit leaves the mark alone.
    await choose(id, chosen);
    await world.ok(world.call(bob, "PATCH", `/help-requests/${id}`, { body: "It stops now." }));
    expect(helpful(await read(id))).toEqual([chosen]);
  });

  it("never shows, nor accepts, a reply under moderation", async () => {
    const id = await ask();
    const chosen = await reply(alice, id, "Memoize the callback.");
    const held = await reply(carol, id, "Something rude.");
    const flag = (responseId: string, flaggedForModeration: boolean) =>
      world.db.update(responses).set({ flaggedForModeration }).where(eq(responses.id, responseId));
    await flag(held, true);
    await world.refused(choosing(bob, id, held), 404, "response_not_found");
    await choose(id, chosen);
    await flag(chosen, true);
    expect((await read(id)).responses).toEqual([]);
    await flag(chosen, false);
    expect(helpful(await read(id))).toEqual([chosen]);
  });

  it("loses the mark with the reply, and stays resolved", async () => {
    const id = await ask();
    const chosen = await reply(alice, id, "Memoize the callback.");
    await choose(id, chosen);
    await world.ok(world.call(alice, "DELETE", `/help-requests/${id}/responses/${chosen}`));
    const detail = await read(id);
    expect([detail.item.status, detail.responses]).toEqual(["resolved", []]);
  });

  it("stays in sight of a mentor who filters by certification", async () => {
    const mentor = await world.user("mentor", "mentor");
    const id = await ask(["react"]);
    const chosen = await reply(alice, id, "Memoize the callback.");
    await reply(carol, id, "Drop the dependency.");
    const filtered = async () =>
      (await read(id, mentor, "?filterByCertifications=true")).responses!.map((one) => one.id);
    expect(await filtered()).toEqual([]);
    await choose(id, chosen);
    expect(await filtered()).toEqual([chosen]);
    // Nor does the filter hide what the mentor wrote.
    const own = await reply(mentor, id, "A third way.");
    expect(await filtered()).toEqual([chosen, own]);
  });

  describe("the summary", () => {
    /** Runs the worker on everything that waits; keeps what it wrote for this request. */
    async function summarize(id: string, during?: () => Promise<unknown>) {
      const written: string[] = [];
      const [request] = await world.db.select().from(helpRequests).where(eq(helpRequests.id, id));
      const write = createSummaryGenerator({ agentUrl: "" });
      await processPendingSummaryEvents(world.db as unknown as AppDatabase, {
        batchSize: 500,
        generateSummary: async (body: AgentSummaryGenerateBody) => {
          const result = await write(body);
          if (body.title === request!.title) {
            written.push(result.summary.split(". ").at(-1)!);
            await during?.();
          }
          return result;
        },
      });
      return written;
    }
    const waiting = async (id: string) => {
      const [event] = await world.db
        .select()
        .from(outboxEvents)
        .where(
          and(
            eq(outboxEvents.aggregateId, id),
            eq(outboxEvents.eventType, HELP_REQUEST_SUMMARY_REQUESTED),
          ),
        );
      return event ? event.processedAt === null : false;
    };

    it("quotes the reply that helped, and follows the author", async () => {
      const id = await ask();
      const chosen = await reply(alice, id, "Memoize the callback");
      await reply(bob, id, "Thanks!");
      await choose(id, chosen);
      expect(await summarize(id)).toEqual([
        `Solution : alice ${world.run} : Memoize the callback`,
      ]);
      // Nothing changed: nothing to write.
      await choose(id, chosen);
      expect(await summarize(id)).toEqual([]);
      await world.ok(world.call(bob, "DELETE", path(id)));
      expect(await summarize(id)).toEqual([`Dernière réponse : bob ${world.run} : Thanks!`]);
      expect((await read(id)).item.aiSummary).toContain("Dernière réponse");
    });

    it("no longer quotes a reply that was deleted", async () => {
      const id = await ask();
      const chosen = await reply(alice, id, "Memoize the callback");
      await choose(id, chosen);
      await summarize(id);
      await world.ok(world.call(alice, "DELETE", `/help-requests/${id}/responses/${chosen}`));
      expect(await summarize(id)).toEqual(["Dernière réponse : aucune."]);
    });

    it("is written once more when the author chooses while it is being written", async () => {
      const id = await ask();
      const first = await reply(alice, id, "Memoize the callback");
      const second = await reply(carol, id, "Drop the dependency");
      await choose(id, first);
      await summarize(id, () => choose(id, second));
      expect(await waiting(id)).toBe(true);
      expect(await summarize(id)).toEqual([`Solution : carol ${world.run} : Drop the dependency`]);
      expect(await waiting(id)).toBe(false);
    });

    it("is written again when a request reopened is resolved another way", async () => {
      const id = await ask();
      const chosen = await reply(alice, id, "Memoize the callback");
      await choose(id, chosen);
      await summarize(id);
      await world.ok(world.call(bob, "PATCH", `/help-requests/${id}`, { status: "open" }));
      await world.ok(world.call(bob, "PATCH", `/help-requests/${id}`, { status: "resolved" }));
      expect(await summarize(id)).toEqual([
        `Dernière réponse : alice ${world.run} : Memoize the callback`,
      ]);
    });
  });

  describe("the notification", () => {
    let sent: HelpRequestPushPayload[];
    let endpoints: string[];

    beforeEach(async () => {
      sent = [];
      endpoints = [];
      resetHelpRequestPushForTests();
      setPushSenderForTests({
        async send(target, body) {
          const payload = JSON.parse(body) as HelpRequestPushPayload;
          if (endpoints.includes(target.endpoint)) sent.push(payload);
          return "sent";
        },
      });
      const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
      endpoints.push(endpoint);
      await world.db
        .insert(pushSubscriptions)
        .values({ userId: alice.id, endpoint, p256dh: "BPub", auth: "secret" });
    });
    afterEach(() => setPushSenderForTests(undefined));

    async function received(expected: number) {
      await vi.waitFor(() => expect(sent).toHaveLength(expected), { timeout: 3000 });
      await new Promise((resolve) => setTimeout(resolve, 60));
      expect(sent).toHaveLength(expected);
    }

    it("tells who replied that it helped, once", async () => {
      const id = await ask();
      const chosen = await reply(alice, id, "Memoize the callback.");
      const { item } = await choose(id, chosen);
      await received(1);
      expect(sent[0]).toEqual({
        type: "help_request",
        helpRequestId: id,
        requestTitle: item.title,
        event: "helpful",
        actorName: `bob ${world.run}`,
        url: `/requests/${id}`,
      });
      await choose(id, chosen);
      await world.ok(world.call(bob, "DELETE", path(id)));
      await choose(id, chosen);
      await received(1);
    });

    it("respects the option of the profile and a block", async () => {
      const id = await ask();
      const chosen = await reply(alice, id, "Memoize the callback.");
      await world.ok(world.call(alice, "PATCH", "/users/me", { notifyOnComment: false }));
      await choose(id, chosen);
      await received(0);
      await world.ok(world.call(alice, "PATCH", "/users/me", { notifyOnComment: true }));
      await world.ok(world.call(alice, "POST", `/users/${bob.id}/block`));
      await world.ok(world.call(bob, "DELETE", path(id)));
      await choose(id, chosen);
      await received(0);
    });
  });
});
