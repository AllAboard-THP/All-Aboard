// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cookies } from "next/headers";

import { DELETE, POST } from "@/app/api/users/me/avatar/route";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));

const fetchMock = vi.fn();

function signIn(token: string | undefined) {
  vi.mocked(cookies).mockResolvedValue({
    get: () => (token ? { name: "access_token", value: token } : undefined),
  } as never);
}

function upload(file?: Blob) {
  const body = new FormData();
  if (file) body.append("file", file, "avatar.jpg");
  return POST(
    new Request("http://localhost/api/users/me/avatar", { method: "POST", body }),
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  signIn("jwt");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("/api/users/me/avatar", () => {
  it("sends the photo to the API and relays its answer", async () => {
    fetchMock.mockResolvedValue(Response.json({ avatarUrl: "https://api/a.webp" }));

    const res = await upload(new Blob(["photo"], { type: "image/jpeg" }));

    expect(await res.json()).toEqual({ avatarUrl: "https://api/a.webp" });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/users\/me\/avatar$/);
    expect(init.headers).toMatchObject({ authorization: "Bearer jwt" });
    expect(JSON.parse(String(init.body))).toEqual({
      imageBase64: Buffer.from("photo").toString("base64"),
      mimeType: "image/jpeg",
    });
  });

  it("refuses a missing file or another type without calling the API", async () => {
    const missing = await upload();
    expect(missing.status).toBe(400);
    expect(await missing.json()).toEqual({ error: "missing_file" });

    const gif = await upload(new Blob(["gif"], { type: "image/gif" }));
    expect(gif.status).toBe(400);
    expect(await gif.json()).toEqual({ error: "invalid_file_type" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("removes the photo", async () => {
    fetchMock.mockResolvedValue(Response.json({ ok: true }));
    const res = await DELETE();
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/users\/me\/avatar$/),
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("needs a session", async () => {
    signIn(undefined);
    expect((await upload(new Blob(["x"], { type: "image/png" }))).status).toBe(401);
    expect((await DELETE()).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
