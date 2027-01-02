/** Passwords are closed in production (ADR 0006), and Google says whether it is on. */
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app.js";

describe("password sign-in and sign-up by environment", () => {
  let app: FastifyInstance;
  beforeEach(async () => {
    vi.stubEnv("JWT_SECRET", "test-jwt-secret-min-32-characters!!");
    vi.stubEnv("MVP_LOGIN_PASSWORD", "shared");
    app = await buildApp({ pool: null });
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await app.close();
  });

  /** A wrong password and an incomplete sign-up: neither gets in, whatever the environment. */
  async function answers(nodeEnv: string, appEnv: string | undefined) {
    vi.stubEnv("NODE_ENV", nodeEnv);
    vi.stubEnv("APP_ENV", appEnv);
    const post = (url: string, payload: object) => app.inject({ method: "POST", url, payload });
    const login = await post("/auth/login", { email: "bob@dev.local", password: "wrong" });
    const register = await post("/auth/register", { email: "new@example.com" });
    return [login, register].map((res) => (res.json() as { error: string }).error);
  }
  const closed = ["password_auth_disabled", "password_auth_disabled"];

  it.each([
    ["production"],
    [" Production "],
    ["prod"],
    [""],
    [undefined],
  ])("is closed in a production build where APP_ENV is %j", async (appEnv) => {
    expect(await answers("production", appEnv)).toEqual(closed);
  });

  it("is closed as soon as APP_ENV says production, whatever the build", async () => {
    expect(await answers("development", "production")).toEqual(closed);
  });

  it.each([["dev"], ["development"], ["staging"]])(
    "stays open on %s, for the demo accounts",
    async (appEnv) => {
      expect(await answers("production", appEnv)).not.toContain("password_auth_disabled");
    },
  );

  it("stays open on a developer's machine and in the tests", async () => {
    expect(await answers("test", undefined)).not.toContain("password_auth_disabled");
  });

  it("answers 403, even with the right shared password", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_ENV", "production");
    const res = await app.inject({
      method: "POST",
      url: "/auth/login",
      payload: { userId: "bob", password: "shared" },
    });
    expect(res.statusCode).toBe(403);
    expect(res.headers["set-cookie"]).toBeUndefined();
  });
});

describe("GET /auth/google/config", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    [true, "secret"],
    [false, ""],
  ])("is public, and says %s with the secret %j", async (configured, secret) => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "client");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", secret);
    vi.stubEnv("OAUTH_GOOGLE_CALLBACK_URL", "http://web.test/api/auth/google/callback");
    vi.stubEnv("WEB_APP_URL", "http://web.test");
    const app = await buildApp({ pool: null });
    try {
      const res = await app.inject({ method: "GET", url: "/auth/google/config" });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ configured });
    } finally {
      await app.close();
    }
  });
});
