import type {
  AttachmentSource,
  ChatMessage,
  ChatMessageAttachment,
  ChatMessageReplyExcerpt,
  CreateConversationBody,
  CreateConversationResponse,
  CreateMessageResponse,
  MessageKind,
} from "@allaboard/types";

import { throwFromApiResponse } from "@/lib/map-api-error";

export async function createConversation(
  body: CreateConversationBody,
): Promise<CreateConversationResponse> {
  const res = await fetch("/api/conversations", {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throwFromApiResponse(res.status, text);
  }
  return JSON.parse(text) as CreateConversationResponse;
}

export async function sendChatMessage(
  conversationId: string,
  body: string,
  replyToMessageId?: string,
): Promise<CreateMessageResponse> {
  const res = await fetch(
    `/api/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify(replyToMessageId ? { body, replyToMessageId } : { body }),
    },
  );
  const text = await res.text();
  if (!res.ok) {
    throwFromApiResponse(res.status, text);
  }
  return JSON.parse(text) as CreateMessageResponse;
}

export type ChatMediaUpload = {
  kind: "audio" | "video" | "image" | "file";
  blob: Blob;
  mimeType: string;
  /** Recordings only. */
  durationMs?: number;
  source: "microphone" | "camera" | "screen" | "upload";
  /** #241 lot 3: original name of an image or PDF. */
  fileName?: string;
  /** #241 lot 2: reply to a message of the conversation. */
  replyToMessageId?: string;
};

const MEDIA_FILE_EXTENSION: Record<string, string> = {
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "video/webm": "webm",
  "video/mp4": "mp4",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "application/pdf": "pdf",
};

/** Multipart body expected by `POST /conversations/:id/messages`. */
export function buildChatMediaFormData(
  recording: ChatMediaUpload,
  caption?: string,
): FormData {
  const formData = new FormData();
  formData.append("kind", recording.kind);
  if (recording.durationMs !== undefined) {
    formData.append("durationMs", String(recording.durationMs));
  }
  formData.append("source", recording.source);
  if (recording.replyToMessageId) {
    formData.append("replyToMessageId", recording.replyToMessageId);
  }
  const extension = MEDIA_FILE_EXTENSION[recording.mimeType] ?? "webm";
  const file =
    recording.blob.type === recording.mimeType
      ? recording.blob
      : new Blob([recording.blob], { type: recording.mimeType });
  formData.append("file", file, recording.fileName ?? `message.${extension}`);
  const trimmed = caption?.trim();
  if (trimmed) {
    formData.append("body", trimmed);
  }
  return formData;
}

export type SendChatMediaOptions = {
  onProgress?: (percent: number) => void;
};

/** Sends audio/video via multipart (kind, file, durationMs, source, optional body). */
export async function sendChatMediaMessage(
  conversationId: string,
  formData: FormData,
  options?: SendChatMediaOptions,
): Promise<CreateMessageResponse> {
  if (options?.onProgress) {
    return postChatMediaWithProgress(
      conversationId,
      formData,
      options.onProgress,
    );
  }

  const res = await fetch(
    `/api/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      method: "POST",
      credentials: "include",
      body: formData,
    },
  );
  const text = await res.text();
  if (!res.ok) {
    throwFromApiResponse(res.status, text);
  }
  return JSON.parse(text) as CreateMessageResponse;
}

function postChatMediaWithProgress(
  conversationId: string,
  formData: FormData,
  onProgress: (percent: number) => void,
): Promise<CreateMessageResponse> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(
      "POST",
      `/api/conversations/${encodeURIComponent(conversationId)}/messages`,
    );
    xhr.withCredentials = true;
    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable || event.total <= 0) {
        return;
      }
      onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        try {
          throwFromApiResponse(xhr.status, xhr.responseText);
        } catch (error) {
          reject(error);
        }
        return;
      }
      try {
        onProgress(100);
        resolve(JSON.parse(xhr.responseText) as CreateMessageResponse);
      } catch (error) {
        reject(error);
      }
    };
    xhr.onerror = () => {
      try {
        throwFromApiResponse(0, "");
      } catch (error) {
        reject(error);
      }
    };
    xhr.send(formData);
  });
}

export async function markConversationRead(conversationId: string): Promise<void> {
  const res = await fetch(
    `/api/conversations/${encodeURIComponent(conversationId)}/read`,
    {
      method: "PATCH",
      credentials: "include",
    },
  );
  if (!res.ok) {
    const text = await res.text();
    throwFromApiResponse(res.status, text);
  }
}

const ATTACHMENT_SOURCES: readonly AttachmentSource[] = [
  "microphone",
  "camera",
  "screen",
  "upload",
];

function isMessageKind(value: unknown): value is MessageKind {
  return (
    value === "text" ||
    value === "audio" ||
    value === "video" ||
    value === "image" ||
    value === "file"
  );
}

function isAttachmentSource(value: unknown): value is AttachmentSource {
  return (
    typeof value === "string" &&
    ATTACHMENT_SOURCES.some((source) => source === value)
  );
}

function parseReplyExcerpt(value: unknown): ChatMessageReplyExcerpt | null {
  if (typeof value !== "object" || value === null) return null;
  const o = value as Record<string, unknown>;
  if (
    typeof o.id !== "string" ||
    typeof o.userId !== "string" ||
    typeof o.userName !== "string" ||
    !isMessageKind(o.kind) ||
    typeof o.deleted !== "boolean"
  ) {
    return null;
  }
  return {
    id: o.id,
    userId: o.userId,
    userName: o.userName,
    kind: o.kind,
    deleted: o.deleted,
    ...(typeof o.excerpt === "string" ? { excerpt: o.excerpt } : {}),
  };
}

function parseChatAttachment(value: unknown): ChatMessageAttachment | null {
  if (typeof value !== "object" || value === null) return null;
  const attachment = value as Record<string, unknown>;
  if (typeof attachment.url !== "string" || attachment.url.length === 0) {
    return null;
  }
  if (
    typeof attachment.mimeType !== "string" ||
    attachment.mimeType.length === 0
  ) {
    return null;
  }
  if (
    typeof attachment.sizeBytes !== "number" ||
    !Number.isFinite(attachment.sizeBytes) ||
    attachment.sizeBytes < 0
  ) {
    return null;
  }
  if (
    attachment.durationMs !== undefined &&
    (typeof attachment.durationMs !== "number" ||
      !Number.isFinite(attachment.durationMs) ||
      attachment.durationMs < 0)
  ) {
    return null;
  }
  if (
    attachment.source !== undefined &&
    !isAttachmentSource(attachment.source)
  ) {
    return null;
  }

  return {
    url: attachment.url,
    mimeType: attachment.mimeType,
    sizeBytes: attachment.sizeBytes,
    ...(typeof attachment.durationMs === "number"
      ? { durationMs: attachment.durationMs }
      : {}),
    ...(isAttachmentSource(attachment.source)
      ? { source: attachment.source }
      : {}),
    ...(typeof attachment.name === "string" && attachment.name
      ? { name: attachment.name }
      : {}),
  };
}

/**
 * Validates a realtime chat payload before it is rendered.
 * Audio and video messages are dropped unless `attachment` is complete.
 */
export function parseChatWsMessage(value: unknown): ChatMessage | null {
  if (typeof value !== "object" || value === null) return null;
  const message = value as Record<string, unknown>;
  if (message.type !== "message" || typeof message.id !== "string" || !message.id) {
    return null;
  }
  if (!isMessageKind(message.kind)) return null;
  if (typeof message.userId !== "string" || typeof message.userName !== "string") {
    return null;
  }
  if (typeof message.createdAt !== "string" || message.createdAt.length === 0) {
    return null;
  }
  if (message.body !== undefined && typeof message.body !== "string") return null;
  if (message.avatarUrl !== undefined && typeof message.avatarUrl !== "string") {
    return null;
  }

  const attachment =
    message.attachment === undefined ? undefined : parseChatAttachment(message.attachment);
  if (message.attachment !== undefined && !attachment) return null;

  const base = {
    id: message.id,
    userId: message.userId,
    userName: message.userName,
    createdAt: message.createdAt,
    type: "message" as const,
    ...(typeof message.avatarUrl === "string" ? { avatarUrl: message.avatarUrl } : {}),
    ...(typeof message.body === "string" && message.body.length > 0
      ? { body: message.body }
      : {}),
    // #241 lot 2: edit mark and quoted message.
    ...(typeof message.editedAt === "string" ? { editedAt: message.editedAt } : {}),
    ...(parseReplyExcerpt(message.replyTo) ? { replyTo: parseReplyExcerpt(message.replyTo)! } : {}),
  };

  if (message.kind === "text") {
    if (typeof message.body !== "string" || message.body.length === 0) return null;
    return { ...base, kind: "text", body: message.body };
  }

  if (!attachment) return null;
  const counts = {
    ...(typeof message.annotationCount === "number"
      ? { annotationCount: message.annotationCount }
      : {}),
    ...(typeof message.unreadAnnotationCount === "number"
      ? { unreadAnnotationCount: message.unreadAnnotationCount }
      : {}),
  };
  return { ...base, kind: message.kind, attachment, ...counts };
}

export async function fetchConversationWsToken(
  conversationId: string,
): Promise<{ token: string; expiresIn: number; apiBaseUrl?: string }> {
  const res = await fetch(
    `/api/conversations/${encodeURIComponent(conversationId)}/ws-token`,
    { credentials: "include", cache: "no-store" },
  );
  const text = await res.text();
  if (!res.ok) {
    throwFromApiResponse(res.status, text);
  }
  return JSON.parse(text) as { token: string; expiresIn: number; apiBaseUrl?: string };
}
