import type pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { WebSocket } from "ws";
import { buildApp } from "./app";

const USER_ID = "2f0c9d4e-7a51-4c7b-9a53-1d6f1f0b8c11";
const CONVERSATION_ID = "8b1f6a52-3c0d-4e9f-8a27-5d4c3b2a1f00";

/** Every query fails, as when the database goes away. No database needed. */
const failingPool = {
  query: () => Promise.reject(new Error("connection terminated")),
  connect: () => Promise.reject(new Error("connection terminated")),
} as unknown as pg.Pool;

describe("error handler", () => {
  let app: Awaited<ReturnType<typeof buildApp>>;
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);

  beforeAll(async () => {
    app = await buildApp({ pool: failingPool });
  });
  afterEach(() => logged.mockClear());
  afterAll(async () => {
    logged.mockRestore();
    await app.close();
  });

  it("hides SQL and parameters from the caller, and logs them", async () => {
    const res = await app.inject({ method: "GET", url: `/users/${USER_ID}?token=secret` });

    expect(res.statusCode).toBe(500);
    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.payload).toBe('{"error":"internal_error"}');

    expect(logged).toHaveBeenCalledTimes(1);
    const [line, error] = logged.mock.calls[0]! as [string, Error];
    // The route, without the query string.
    expect(line).toBe("api: GET /users/:id failed");
    // What the caller would have received: proves the forced error carries SQL.
    expect(error.message).toContain("Failed query: select");
    expect(error.message).toContain("password_hash");
    expect(error.message).toContain(USER_ID);
  });

  // Vitest also fails the run on an unhandled rejection, which stops the process
  // outside the tests.
  it.each([
    ["/conversations/:id/ws", `/conversations/${CONVERSATION_ID}/ws`],
    ["/me/ws", "/me/ws"],
  ])("closes the socket %s when a query fails", async (route, path) => {
    await app.ready();
    const token = app.jwt.sign({ sub: USER_ID });
    const closed = new Promise<[number, string]>((resolve, reject) => {
      const onInit = (ws: WebSocket) =>
        ws.on("close", (code, reason) => resolve([code, String(reason)]));
      app.injectWS(`${path}?token=${token}`, {}, { onInit }).catch(reject);
    });
    expect(await closed).toEqual([1011, "internal_error"]);

    expect(logged).toHaveBeenCalledTimes(1);
    const [line, error] = logged.mock.calls[0]! as [string, Error];
    expect(line).toBe(`api: socket ${route} failed`);
    expect(error.message).toContain("Failed query: select");

    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
  });

  it("keeps the 4xx answers of Fastify", async () => {
    const json = { "content-type": "application/json" };
    const post = (payload: string, headers: Record<string, string> = json) =>
      app.inject({ method: "POST", url: "/auth/login", headers, payload });

    const badJson = await post("{ not json");
    expect(badJson.statusCode).toBe(400);
    expect(badJson.json()).toMatchObject({
      statusCode: 400,
      code: "FST_ERR_CTP_INVALID_JSON_BODY",
      error: "Bad Request",
    });

    const tooLarge = await post(JSON.stringify({ email: "a".repeat(1024 * 1024) }));
    expect(tooLarge.statusCode).toBe(413);
    expect(tooLarge.json()).toMatchObject({
      statusCode: 413,
      code: "FST_ERR_CTP_BODY_TOO_LARGE",
      error: "Payload Too Large",
    });

    const badType = await post("x", { "content-type": "application/x-unknown" });
    expect(badType.statusCode).toBe(415);
    expect(badType.json()).toMatchObject({ code: "FST_ERR_CTP_INVALID_MEDIA_TYPE" });

    expect(logged).not.toHaveBeenCalled();
  });
});
