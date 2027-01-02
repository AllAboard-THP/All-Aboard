import { describe, expect, it } from "vitest";

import {
  MESSAGE_AUDIO_MAX_BYTES,
  MESSAGE_SCREEN_MAX_BYTES,
  MESSAGE_SCREEN_MAX_DURATION_MS,
  MESSAGE_VIDEO_MAX_BYTES,
  MESSAGE_VIDEO_MAX_DURATION_MS,
  bufferMatchesMimeType,
  validateMessageMediaDuration,
  validateMessageMediaMimeType,
  validateMessageMediaSize,
  validateMessageMediaSource,
  validateMessageMediaUpload,
  MESSAGE_ATTACHMENT_MAX_BYTES,
  sanitizeAttachmentName,
  sniffMediaMimeType,
} from "./message-media-upload-rules.js";

const webmHeader = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x00]);
const oggHeader = Buffer.from("OggS\x00", "ascii");
const mp4Header = Buffer.concat([
  Buffer.alloc(4),
  Buffer.from("ftypisom", "ascii"),
]);

describe("message-media-upload-rules", () => {
  it("accepts allowed audio and video mime types", () => {
    expect(validateMessageMediaMimeType("audio", "audio/webm")).toBeNull();
    expect(validateMessageMediaMimeType("video", "video/mp4")).toBeNull();
  });

  it("rejects mime types outside the allowed set", () => {
    expect(validateMessageMediaMimeType("audio", "video/webm")).toBe(
      "invalid_file_type",
    );
    expect(validateMessageMediaMimeType("video", "audio/ogg")).toBe(
      "invalid_file_type",
    );
  });

  it("validates attachment source per kind", () => {
    expect(validateMessageMediaSource("audio", "microphone")).toBeNull();
    expect(validateMessageMediaSource("audio", "camera")).toBe(
      "invalid_media_source",
    );
    expect(validateMessageMediaSource("video", "screen")).toBeNull();
  });

  it("enforces size and duration limits", () => {
    expect(validateMessageMediaSize("audio", MESSAGE_AUDIO_MAX_BYTES)).toBeNull();
    expect(validateMessageMediaSize("audio", MESSAGE_AUDIO_MAX_BYTES + 1)).toBe(
      "file_too_large",
    );
    expect(
      validateMessageMediaDuration("video", MESSAGE_VIDEO_MAX_DURATION_MS),
    ).toBeNull();
    expect(
      validateMessageMediaDuration(
        "video",
        MESSAGE_VIDEO_MAX_DURATION_MS + 1,
      ),
    ).toBe("duration_exceeded");
  });

  it("gives screen recordings 5 min and 100 MB, camera videos keep 3 min and 50 MB", () => {
    expect(MESSAGE_SCREEN_MAX_BYTES).toBe(100 * 1024 * 1024);
    expect(MESSAGE_SCREEN_MAX_DURATION_MS).toBe(300_000);

    expect(
      validateMessageMediaSize("video", MESSAGE_SCREEN_MAX_BYTES, "screen"),
    ).toBeNull();
    expect(
      validateMessageMediaSize("video", MESSAGE_SCREEN_MAX_BYTES + 1, "screen"),
    ).toBe("file_too_large");
    expect(
      validateMessageMediaSize("video", MESSAGE_VIDEO_MAX_BYTES + 1, "camera"),
    ).toBe("file_too_large");

    expect(
      validateMessageMediaDuration("video", MESSAGE_SCREEN_MAX_DURATION_MS, "screen"),
    ).toBeNull();
    expect(
      validateMessageMediaDuration("video", MESSAGE_SCREEN_MAX_DURATION_MS + 1, "screen"),
    ).toBe("duration_exceeded");
    expect(
      validateMessageMediaDuration("video", MESSAGE_VIDEO_MAX_DURATION_MS + 1, "camera"),
    ).toBe("duration_exceeded");
  });

  it("applies the screen limits to a whole upload", () => {
    const upload = {
      kind: "video" as const,
      mimeType: "video/webm",
      sizeBytes: 80 * 1024 * 1024,
      durationMs: 240_000,
      buffer: webmHeader,
    };
    expect(validateMessageMediaUpload({ ...upload, source: "screen" })).toBeNull();
    expect(validateMessageMediaUpload({ ...upload, source: "camera" })).toBe(
      "file_too_large",
    );
    expect(
      validateMessageMediaUpload({ ...upload, sizeBytes: 1024, source: "camera" }),
    ).toBe("invalid_duration");
  });

  it("sniffs magic bytes for supported containers", () => {
    expect(bufferMatchesMimeType(webmHeader, "audio/webm")).toBe(true);
    expect(bufferMatchesMimeType(webmHeader, "video/webm")).toBe(true);
    expect(bufferMatchesMimeType(oggHeader, "audio/ogg")).toBe(true);
    expect(bufferMatchesMimeType(mp4Header, "video/mp4")).toBe(true);
    expect(bufferMatchesMimeType(Buffer.from("not-media"), "audio/webm")).toBe(
      false,
    );
  });

  describe("images and PDF (#241 lot 3)", () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const gif = Buffer.from("GIF89a\x01\x00\x01\x00", "latin1");
    const webp = Buffer.from("RIFF\x10\x00\x00\x00WEBPVP8 ", "latin1");
    const pdf = Buffer.from("%PDF-1.7\n%\xe2\xe3", "latin1");

    it("sniffs each format from its first bytes", () => {
      expect(sniffMediaMimeType(png)).toBe("image/png");
      expect(sniffMediaMimeType(jpeg)).toBe("image/jpeg");
      expect(sniffMediaMimeType(gif)).toBe("image/gif");
      expect(sniffMediaMimeType(webp)).toBe("image/webp");
      expect(sniffMediaMimeType(pdf)).toBe("application/pdf");
      expect(bufferMatchesMimeType(png, "image/jpeg")).toBe(false);
      expect(bufferMatchesMimeType(Buffer.from("<svg></svg>"), "image/png")).toBe(false);
    });

    const upload = (overrides: Partial<Parameters<typeof validateMessageMediaUpload>[0]>) =>
      validateMessageMediaUpload({
        kind: "image",
        mimeType: "image/png",
        sizeBytes: png.length,
        durationMs: undefined,
        source: "upload",
        buffer: png,
        ...overrides,
      });

    it("accepts images and PDF from an upload, without a duration", () => {
      expect(upload({})).toBeNull();
      expect(upload({ kind: "file", mimeType: "application/pdf", buffer: pdf })).toBeNull();
      expect(upload({ mimeType: "image/webp", buffer: webp })).toBeNull();
    });

    it("refuses wrong types, lying bytes, wrong sources and files over 10 MB", () => {
      expect(upload({ mimeType: "image/svg+xml" })).toBe("invalid_file_type");
      expect(upload({ kind: "file", mimeType: "image/png" })).toBe("invalid_file_type");
      expect(upload({ kind: "file", mimeType: "application/pdf", buffer: png })).toBe("invalid_file_type");
      expect(upload({ source: "camera" })).toBe("invalid_media_source");
      expect(
        validateMessageMediaUpload({
          kind: "audio",
          mimeType: "audio/webm",
          sizeBytes: 5,
          durationMs: 1000,
          source: "upload",
          buffer: webmHeader,
        }),
      ).toBe("invalid_media_source");
      expect(upload({ sizeBytes: MESSAGE_ATTACHMENT_MAX_BYTES + 1 })).toBe("file_too_large");
      expect(upload({ sizeBytes: MESSAGE_ATTACHMENT_MAX_BYTES })).toBeNull();
    });

    it("cleans file names", () => {
      expect(sanitizeAttachmentName("../../etc/passwd")).toBe("passwd");
      expect(sanitizeAttachmentName("C:\\Users\\me\\Relevé \"mai\".pdf")).toBe("Relevé mai.pdf");
      expect(sanitizeAttachmentName("a\u0000b\nc.png")).toBe("abc.png");
      expect(sanitizeAttachmentName("   ")).toBeUndefined();
      expect(sanitizeAttachmentName("x".repeat(300))).toHaveLength(200);
    });
  });
});
