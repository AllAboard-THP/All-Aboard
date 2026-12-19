import { describe, expect, it } from "vitest";

import { parseMessagesListResponse } from "@/lib/api-server";
import { buildChatMediaFormData, parseChatWsMessage } from "@/lib/chat-client";
import { fitWithin, shouldReencodeImage, stripImageMetadata } from "@/lib/chat-image-upload";

describe("images and PDF on the web (#241 lot 3)", () => {
  it("builds the multipart body of an image without a duration, with its name", () => {
    const form = buildChatMediaFormData(
      {
        kind: "image",
        blob: new Blob(["png"], { type: "image/png" }),
        mimeType: "image/png",
        source: "upload",
        fileName: "erreur écran.png",
      },
      " Regarde ",
    );
    expect(form.get("kind")).toBe("image");
    expect(form.get("source")).toBe("upload");
    expect(form.get("durationMs")).toBeNull();
    expect(form.get("body")).toBe("Regarde");
    expect((form.get("file") as File).name).toBe("erreur écran.png");
  });

  it("re-encodes JPEG, PNG and WebP only, and never upscales", () => {
    expect(shouldReencodeImage("image/jpeg")).toBe(true);
    expect(shouldReencodeImage("image/webp")).toBe(true);
    expect(shouldReencodeImage("image/gif")).toBe(false);
    expect(shouldReencodeImage("application/pdf")).toBe(false);
    expect(fitWithin(4000, 3000)).toEqual({ width: 2560, height: 1920 });
    expect(fitWithin(1200, 5120)).toEqual({ width: 600, height: 2560 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it("keeps the file when the browser cannot re-encode it", async () => {
    const gif = new File(["GIF89a"], "anim.gif", { type: "image/gif" });
    expect(await stripImageMetadata(gif)).toBe(gif);
    // jsdom has no createImageBitmap: the original goes through.
    const jpeg = new File(["\xff\xd8\xff"], "photo.jpg", { type: "image/jpeg" });
    expect(await stripImageMetadata(jpeg)).toBe(jpeg);
  });

  it("accepts image and file messages from REST and the socket", () => {
    const pdf = {
      id: "m1",
      kind: "file",
      userId: "u1",
      userName: "Alice",
      createdAt: "t",
      type: "message",
      attachment: { url: "https://r2/x.pdf", mimeType: "application/pdf", sizeBytes: 10, source: "upload", name: "cours.pdf" },
    };
    expect(parseChatWsMessage(pdf)).toMatchObject({ kind: "file", attachment: { name: "cours.pdf", source: "upload" } });
    expect(
      parseMessagesListResponse({ items: [pdf, { ...pdf, id: "m2", kind: "image" }], pagination: { page: 1, limit: 50, total: 2 } }).items,
    ).toHaveLength(2);
  });
});
