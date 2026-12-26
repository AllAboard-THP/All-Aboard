import { describe, expect, it } from "vitest";

import {
  CHAT_ATTACHMENT_MAX_BYTES,
  attachmentKindFor,
  formatFileSize,
  validateChatAttachment,
} from "./chat-attachments";

describe("chat attachments (#241 lot 3)", () => {
  it("accepts images and PDF up to 10 MB", () => {
    expect(attachmentKindFor("image/webp")).toBe("image");
    expect(attachmentKindFor("application/pdf")).toBe("file");
    expect(attachmentKindFor("image/svg+xml")).toBeNull();
    expect(validateChatAttachment({ type: "image/png", size: CHAT_ATTACHMENT_MAX_BYTES })).toBeNull();
    expect(validateChatAttachment({ type: "image/png", size: CHAT_ATTACHMENT_MAX_BYTES + 1 })).toBe("too_large");
    expect(validateChatAttachment({ type: "text/plain", size: 10 })).toBe("invalid_type");
    expect(validateChatAttachment({ type: "application/pdf", size: 0 })).toBe("too_large");
  });

  it("formats sizes in French and English", () => {
    expect(formatFileSize(512)).toBe("512 o");
    expect(formatFileSize(350 * 1024)).toBe("350 Ko");
    expect(formatFileSize(1.25 * 1024 * 1024)).toBe("1,3 Mo");
    expect(formatFileSize(1.25 * 1024 * 1024, "en-US")).toBe("1.3 MB");
  });
});
