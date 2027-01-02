import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cookies } from "next/headers";

import { DELETE as messageDelete } from "@/app/api/conversations/[id]/messages/[messageId]/route";
import { POST as reportPost } from "@/app/api/conversations/[id]/reports/route";
import { DELETE as unblock, POST as block } from "@/app/api/users/[id]/block/route";
import { PATCH as adminReportPatch } from "@/app/api/admin/chat-reports/[id]/route";

vi.mock("@/lib/api-server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-server")>();
  return { ...actual, getApiBaseUrl: () => "http://api.test:4000" };
});

vi.mock("next/headers", () => ({ cookies: vi.fn() }));

function mockToken(token: string | undefined) {
  vi.mocked(cookies).mockResolvedValue({
    get: (name: string) => (name === "access_token" && token ? { value: token } : undefined),
  } as Awaited<ReturnType<typeof cookies>>);
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const params = <T extends Record<string, string>>(p: T) => ({ params: Promise.resolve(p) });

describe("BFF chat safety (#241)", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    mockToken("jwt-user");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function lastCall() {
    const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
    return { url, init };
  }

  it("relays message deletion and passes API errors through", async () => {
    fetchMock.mockResolvedValueOnce(json({ item: { id: "m1", deletedAt: "2026-12-18T10:00:00Z" } }));
    const ok = await messageDelete(new Request("http://localhost/x", { method: "DELETE" }), params({ id: "c 1", messageId: "m1" }));
    expect(ok.status).toBe(200);
    expect(lastCall().url).toBe("http://api.test:4000/conversations/c%201/messages/m1");
    expect(lastCall().init).toMatchObject({
      method: "DELETE",
      headers: { authorization: "Bearer jwt-user" },
    });

    fetchMock.mockResolvedValueOnce(json({ error: "not_author" }, 403));
    const denied = await messageDelete(new Request("http://localhost/x"), params({ id: "c1", messageId: "m1" }));
    expect(denied.status).toBe(403);
    expect(await denied.json()).toEqual({ error: "not_author" });
  });

  it("relays reports with their JSON body", async () => {
    fetchMock.mockResolvedValueOnce(json({ item: { id: "r1", status: "open" }, blocked: true }, 201));
    const body = JSON.stringify({ messageId: "m1", reason: "spam", block: true });
    const res = await reportPost(
      new Request("http://localhost/x", { method: "POST", body }),
      params({ id: "c1" }),
    );
    expect(res.status).toBe(201);
    expect(lastCall().url).toBe("http://api.test:4000/conversations/c1/reports");
    expect(lastCall().init).toMatchObject({ method: "POST", body });
  });

  it("relays block and unblock, and refuses without a session", async () => {
    fetchMock.mockResolvedValueOnce(json({ blocked: true }));
    await block(new Request("http://localhost/x", { method: "POST" }), params({ id: "u1" }));
    expect(lastCall()).toMatchObject({
      url: "http://api.test:4000/users/u1/block",
      init: { method: "POST" },
    });
    fetchMock.mockResolvedValueOnce(json({ blocked: false }));
    await unblock(new Request("http://localhost/x", { method: "DELETE" }), params({ id: "u1" }));
    expect(lastCall().init).toMatchObject({ method: "DELETE" });

    mockToken(undefined);
    const anonymous = await block(new Request("http://localhost/x"), params({ id: "u1" }));
    expect(anonymous.status).toBe(401);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("relays admin report updates", async () => {
    fetchMock.mockResolvedValueOnce(json({ item: { id: "r1", status: "resolved" } }));
    const body = JSON.stringify({ status: "resolved", deleteMessage: true });
    const res = await adminReportPatch(
      new Request("http://localhost/x", { method: "PATCH", body }),
      params({ id: "r1" }),
    );
    expect(res.status).toBe(200);
    expect(lastCall()).toMatchObject({
      url: "http://api.test:4000/admin/chat-reports/r1",
      init: { method: "PATCH", body },
    });
  });
});
