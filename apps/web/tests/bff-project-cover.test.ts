import { beforeEach, describe, expect, it, vi } from "vitest";

import { DELETE, PUT } from "@/app/api/projects/[id]/cover/route";
import { GET } from "@/app/api/projects/[id]/cover/[version]/route";
import { COVER_MAX_BYTES } from "@/lib/project-cover";

const token = vi.fn<() => string | undefined>();
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (token() ? { value: token() } : undefined) }),
}));

const fetchMock = vi.fn();
const project = { params: Promise.resolve({ id: "p-1" }) };
const version = { params: Promise.resolve({ id: "p-1", version: "v-1" }) };
const send = (body: Uint8Array<ArrayBuffer>) =>
  PUT(
    new Request("http://web.test/api/projects/p-1/cover", {
      method: "PUT",
      headers: { "content-type": "image/png" },
      body,
    }),
    project,
  );

beforeEach(() => {
  token.mockReset().mockReturnValue("jwt");
  fetchMock.mockReset().mockResolvedValue(Response.json({ item: {} }));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("API_URL", "http://api.test:4000");
});

describe("cover routes of the web app", () => {
  it("relays the picture as it is", async () => {
    expect((await send(new Uint8Array([1, 2, 3]))).status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("http://api.test:4000/projects/p-1/cover");
    expect(init).toMatchObject({
      method: "PUT",
      headers: { "content-type": "image/png", authorization: "Bearer jwt" },
    });
    expect([...new Uint8Array(init.body)]).toEqual([1, 2, 3]);
  });

  it("stops a heavy file, and one without a session", async () => {
    expect((await send(new Uint8Array(COVER_MAX_BYTES + 1))).status).toBe(413);
    token.mockReturnValue(undefined);
    expect((await send(new Uint8Array(1))).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("removes a cover", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    expect((await DELETE(new Request("http://web.test"), project)).status).toBe(204);
    expect(fetchMock.mock.calls[0]![1].method).toBe("DELETE");
  });

  it("serves a cover to visitors, with the headers of the API", async () => {
    token.mockReturnValue(undefined);
    fetchMock.mockResolvedValue(
      new Response("image", {
        headers: {
          "content-type": "image/jpeg",
          "cache-control": "private, max-age=86400",
          "x-content-type-options": "nosniff",
          "x-internal": "no",
        },
      }),
    );
    const res = await GET(new Request("http://web.test/x?format=share"), version);
    expect(fetchMock.mock.calls[0]![0]).toBe(
      "http://api.test:4000/projects/p-1/cover/v-1?format=share",
    );
    expect(fetchMock.mock.calls[0]![1].headers).toEqual({});
    expect(Object.fromEntries(res.headers)).toEqual({
      "content-type": "image/jpeg",
      "cache-control": "private, max-age=86400",
      "x-content-type-options": "nosniff",
    });
    expect(await res.text()).toBe("image");
  });
});
