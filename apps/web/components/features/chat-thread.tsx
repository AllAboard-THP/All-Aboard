"use client";

import type { ChatMessage } from "@allaboard/types";
import type { RecordedMedia } from "@allaboard/ui/hooks/media-recorder";
import { cn } from "@allaboard/ui/lib/utils";
import { withWebmDuration } from "@allaboard/ui/lib/webm-duration";
import {
  ChatComposerSession,
  type ChatComposerLabels,
} from "@allaboard/ui/patterns/chat-composer";
import {
  ChatMessageContent,
  type ChatBubbleLabels,
} from "@allaboard/ui/patterns/chat-message-bubbles";
import {
  ChatBlockedNotice,
  ChatConversationMenu,
  ChatDeleteDialog,
  ChatMessageMenu,
  ChatReportDialog,
  type ChatReportSubmission,
  type ChatSafetyLabels,
} from "@allaboard/ui/patterns/chat-safety";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import type { AppLocale } from "@/i18n/routing";
import { VideoMessageAnnotations } from "@/components/features/video-message-annotations";
import {
  createAnnotationBus,
  parseAnnotationSocketEvent,
} from "@/lib/annotation-client";
import {
  buildChatMediaFormData,
  fetchConversationWsToken,
  markConversationRead,
  parseChatWsMessage,
  sendChatMediaMessage,
  sendChatMessage,
} from "@/lib/chat-client";
import {
  asDeletedMessage,
  blockChatUser,
  deleteChatMessage,
  parseMessageDeletedEvent,
  reportInConversation,
  unblockChatUser,
} from "@/lib/chat-safety-client";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";
import { buildConversationWsUrl } from "@/lib/public-api-url";
import { useRouter } from "@/i18n/navigation";

type CurrentUser = {
  userId: string;
  displayName: string;
  avatarUrl?: string;
};

type Props = {
  conversationId: string;
  initialMessages: ChatMessage[];
  currentUser: CurrentUser;
  locale: AppLocale;
  peerDisplayName: string;
  peerAvatarUrl?: string;
  /** #241: the other participant, for report and block. */
  peerId?: string;
  blockedByMe?: boolean;
  canSend?: boolean;
};

type ReportTarget = { kind: "message"; messageId: string } | { kind: "person" };

function isBlockedError(error: unknown): boolean {
  return error instanceof ApiRequestError && error.code === "blocked";
}

type DisplayMessage = ChatMessage & { optimistic?: boolean };

function formatMessageTime(iso: string, locale: AppLocale): string {
  const bcp47 = locale === "fr" ? "fr-FR" : "en-US";
  return new Date(iso).toLocaleTimeString(bcp47, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function participantInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function upsertMessage(
  messages: DisplayMessage[],
  message: ChatMessage,
): DisplayMessage[] {
  if (messages.some((m) => m.id === message.id)) {
    return messages;
  }
  const withoutOptimisticDup = messages.filter((existing) => {
    if (!existing.optimistic || existing.userId !== message.userId) return true;
    if (existing.kind !== message.kind) return true;
    return existing.body !== message.body;
  });
  return [...withoutOptimisticDup, message];
}

function replaceOptimistic(
  messages: DisplayMessage[],
  optimisticId: string,
  message: ChatMessage,
): DisplayMessage[] {
  const hasReal = messages.some((item) => item.id === message.id);
  if (hasReal) {
    return messages.filter((item) => item.id !== optimisticId);
  }
  return messages.map((item) => (item.id === optimisticId ? message : item));
}

export function ChatThread({
  conversationId,
  initialMessages,
  currentUser,
  locale,
  peerDisplayName,
  peerAvatarUrl,
  peerId,
  blockedByMe: initialBlockedByMe = false,
  canSend: initialCanSend = true,
}: Props) {
  const t = useTranslations("messages");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const [messages, setMessages] = useState<DisplayMessage[]>(initialMessages);
  const [blockedByMe, setBlockedByMe] = useState(initialBlockedByMe);
  const [canSend, setCanSend] = useState(initialCanSend);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [actionPending, setActionPending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [annotationBus] = useState(createAnnotationBus);
  const conversationIdRef = useRef(conversationId);
  conversationIdRef.current = conversationId;

  const bubbleLabels: ChatBubbleLabels = {
    voiceMessage: t("previewVoice"),
    videoMessage: t("previewVideo"),
    sending: t("sendPending"),
    duration: t("duration"),
    deleted: t("messageDeleted"),
  };

  const safetyLabels: ChatSafetyLabels = {
    messageActions: t("safetyMessageActions"),
    conversationActions: t("safetyConversationActions"),
    deleteMessage: t("safetyDelete"),
    reportMessage: t("safetyReport"),
    reportPerson: t("safetyReportPerson", { name: peerDisplayName }),
    block: t("safetyBlock", { name: peerDisplayName }),
    unblock: t("safetyUnblock", { name: peerDisplayName }),
    deleteTitle: t("safetyDeleteTitle"),
    deleteDescription: t("safetyDeleteDescription"),
    deleteConfirm: t("safetyDeleteConfirm"),
    cancel: t("safetyCancel"),
    reportMessageTitle: t("safetyReportMessageTitle"),
    reportPersonTitle: t("safetyReportPersonTitle", { name: peerDisplayName }),
    reportDescription: t("safetyReportDescription"),
    reasonLegend: t("safetyReasonLegend"),
    reasons: {
      spam: t("safetyReasonSpam"),
      harassment: t("safetyReasonHarassment"),
      inappropriate: t("safetyReasonInappropriate"),
      other: t("safetyReasonOther"),
    },
    detailsLabel: t("safetyDetailsLabel"),
    detailsPlaceholder: t("safetyDetailsPlaceholder"),
    alsoBlock: t("safetyAlsoBlock", { name: peerDisplayName }),
    reportSubmit: t("safetyReportSubmit"),
    reportSent: t("safetyReportSent"),
    blockedByMe: t("safetyBlockedByMe", { name: peerDisplayName }),
    blockedByOther: t("safetyBlockedByOther"),
  };

  function errorText(error: unknown): string {
    const key =
      error instanceof ApiRequestError ?
        mapApiError({ status: error.status, body: { error: error.code } })
      : "unknown";
    return tErrors(key);
  }

  const composerLabels: ChatComposerLabels = {
    send: t("send"),
    sendPending: t("sendPending"),
    sendLabel: t("sendLabel"),
    sendPlaceholder: t("sendPlaceholder"),
    sendError: t("sendError"),
    retry: t("retrySend"),
    uploadProgress: t("uploadProgress"),
    captionPlaceholder: t("captionPlaceholder"),
    microphone: t("microphone"),
    camera: t("camera"),
    screen: t("screen"),
    stop: t("stopRecording"),
    discard: t("discardRecording"),
    livePreview: t("recorderLivePreview"),
    previewAudio: t("recorderPreviewAudio"),
    previewVideo: t("recorderPreviewVideo"),
    remaining: t("recorderRemaining"),
    permissionDenied: t("recorderPermissionDenied"),
    insecureContext: t("recorderInsecureContext"),
    notSupported: t("recorderNotSupported"),
    fileTooLarge: t("recorderFileTooLarge"),
    noData: t("recorderNoData"),
    screenUnsupported: t("recorderScreenUnsupported"),
    screenSetupTitle: t("recorderScreenSetupTitle"),
    screenMicrophone: t("recorderScreenMicrophone"),
    screenSound: t("recorderScreenSound"),
    startScreen: t("recorderStartScreen"),
    cancel: t("recorderCancel"),
    audioMicrophoneUnavailable: t("recorderAudioMicrophoneUnavailable"),
    audioScreenUnavailable: t("recorderAudioScreenUnavailable"),
    audioSilent: t("recorderAudioSilent"),
  };

  useEffect(() => {
    setMessages(initialMessages);
  }, [conversationId, initialMessages]);

  useEffect(() => {
    setBlockedByMe(initialBlockedByMe);
    setCanSend(initialCanSend);
  }, [conversationId, initialBlockedByMe, initialCanSend]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    markConversationRead(conversationId).catch(() => {
      /* non-blocking */
    });
  }, [conversationId]);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;

    async function connect() {
      if (disposed) return;
      try {
        const { token } = await fetchConversationWsToken(conversationId);
        if (disposed) return;
        const url = buildConversationWsUrl(conversationId, token);
        ws = new WebSocket(url);

        ws.onmessage = (event) => {
          try {
            const payload: unknown = JSON.parse(String(event.data));
            const message = parseChatWsMessage(payload);
            if (message) {
              setMessages((prev) => upsertMessage(prev, message));
              return;
            }
            // #241: a deleted message turns into its placeholder for both.
            const deleted = parseMessageDeletedEvent(payload);
            if (deleted) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === deleted.messageId ? asDeletedMessage(m, deleted.deletedAt) : m,
                ),
              );
              return;
            }
            // #197: annotation events go to the video message they belong to.
            const annotationEvent = parseAnnotationSocketEvent(payload);
            if (annotationEvent) annotationBus.emit(annotationEvent);
          } catch {
            /* ignore malformed payloads */
          }
        };

        ws.onclose = () => {
          if (!disposed) {
            reconnectTimer = setTimeout(() => {
              connect();
            }, 3000);
          }
        };
      } catch {
        if (!disposed) {
          reconnectTimer = setTimeout(() => {
            connect();
          }, 5000);
        }
      }
    }

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [annotationBus, conversationId]);

  const sendText = useCallback(
    async (body: string) => {
      const requestConversationId = conversationId;
      const optimistic: DisplayMessage = {
        id: `opt-${Date.now()}`,
        kind: "text",
        body,
        userId: currentUser.userId,
        userName: currentUser.displayName,
        avatarUrl: currentUser.avatarUrl,
        createdAt: new Date().toISOString(),
        type: "message",
        optimistic: true,
      };

      setMessages((prev) => [...prev, optimistic]);

      try {
        const { item } = await sendChatMessage(conversationId, body);
        if (conversationIdRef.current !== requestConversationId) return;
        setMessages((prev) => replaceOptimistic(prev, optimistic.id, item));
      } catch (error) {
        if (conversationIdRef.current === requestConversationId) {
          setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
          if (isBlockedError(error)) setCanSend(false);
        }
        throw error;
      }
    },
    [conversationId, currentUser],
  );

  const sendMedia = useCallback(
    async (
      recording: RecordedMedia,
      caption: string,
      onProgress: (percent: number) => void,
    ) => {
      const requestConversationId = conversationId;
      const optimistic: DisplayMessage = {
        id: `opt-${Date.now()}`,
        kind: recording.kind,
        body: caption || undefined,
        attachment: {
          url: recording.previewUrl,
          mimeType: recording.mimeType,
          sizeBytes: recording.blob.size,
          durationMs: recording.durationMs,
          source: recording.source,
        },
        userId: currentUser.userId,
        userName: currentUser.displayName,
        avatarUrl: currentUser.avatarUrl,
        createdAt: new Date().toISOString(),
        type: "message",
        optimistic: true,
      };

      setMessages((prev) => [...prev, optimistic]);

      try {
        // Recorded WebM has no duration in its header: write it before upload
        // so every player knows the length and can seek.
        const blob = await withWebmDuration(recording.blob, recording.durationMs);
        const { item } = await sendChatMediaMessage(
          conversationId,
          buildChatMediaFormData({ ...recording, blob }, caption),
          { onProgress },
        );
        if (conversationIdRef.current !== requestConversationId) return;
        setMessages((prev) => replaceOptimistic(prev, optimistic.id, item));
      } catch (error) {
        if (conversationIdRef.current === requestConversationId) {
          setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
          if (isBlockedError(error)) setCanSend(false);
        }
        throw error;
      }
    },
    [conversationId, currentUser],
  );

  async function confirmDelete() {
    if (!deleteTarget) return;
    setActionPending(true);
    setActionError(null);
    try {
      const { item } = await deleteChatMessage(conversationId, deleteTarget);
      setMessages((prev) =>
        prev.map((m) => (m.id === item.id ? asDeletedMessage(m, item.deletedAt!) : m)),
      );
      setDeleteTarget(null);
      router.refresh();
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setActionPending(false);
    }
  }

  async function submitReport(report: ChatReportSubmission) {
    if (!reportTarget) return;
    setActionPending(true);
    setActionError(null);
    try {
      const { blocked } = await reportInConversation(conversationId, {
        reason: report.reason,
        ...(report.details ? { details: report.details } : {}),
        ...(reportTarget.kind === "message" ? { messageId: reportTarget.messageId } : {}),
        ...(report.block ? { block: true } : {}),
      });
      setReportTarget(null);
      toast.success(safetyLabels.reportSent);
      if (blocked) {
        setBlockedByMe(true);
        setCanSend(false);
        router.refresh();
      }
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setActionPending(false);
    }
  }

  async function block() {
    if (!peerId || !window.confirm(t("safetyBlockConfirm", { name: peerDisplayName }))) {
      return;
    }
    try {
      await blockChatUser(peerId);
      setBlockedByMe(true);
      setCanSend(false);
      router.refresh();
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  async function unblock() {
    if (!peerId) return;
    setActionPending(true);
    try {
      await unblockChatUser(peerId);
      setBlockedByMe(false);
      // The other person may still block the viewer: the server decides.
      router.refresh();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setActionPending(false);
    }
  }

  const peerAvatar = peerAvatarUrl?.trim() ? peerAvatarUrl.trim() : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="chat-thread">
      <header className="flex items-center gap-3 border-b border-border px-4 py-3">
        {peerAvatar ? (
          // eslint-disable-next-line @next/next/no-img-element -- peer avatar URL
          <img
            src={peerAvatar}
            alt={peerDisplayName}
            className="size-10 rounded-full border border-border object-cover"
          />
        ) : (
          <div
            aria-hidden
            className="flex size-10 items-center justify-center rounded-full border border-border bg-muted text-sm font-semibold text-muted-foreground"
          >
            {participantInitials(peerDisplayName)}
          </div>
        )}
        <h2 className="m-0 text-base font-semibold text-foreground">
          {peerDisplayName}
        </h2>
        {peerId ? (
          <div className="ml-auto">
            <ChatConversationMenu
              labels={safetyLabels}
              blockedByMe={blockedByMe}
              onReport={() => {
                setActionError(null);
                setReportTarget({ kind: "person" });
              }}
              onBlock={block}
              onUnblock={unblock}
            />
          </div>
        ) : null}
      </header>

      <div
        className="flex-1 overflow-y-auto p-4 space-y-4"
        aria-label={t("threadMessagesAria")}
      >
        {messages.map((msg) => {
          const isMine = msg.userId === currentUser.userId;
          const avatar = isMine
            ? currentUser.avatarUrl?.trim() || null
            : peerAvatar;
          const name = isMine ? currentUser.displayName : peerDisplayName;
          const deleted = Boolean(msg.deletedAt);
          const actionable = !msg.optimistic && !deleted;

          return (
            <div
              key={msg.id}
              className={cn(
                "flex items-end gap-2",
                isMine ? "flex-row-reverse" : "flex-row",
              )}
              data-testid="chat-message"
            >
              {!isMine &&
                (avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={avatar}
                    alt={name}
                    className="mb-1 size-7 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <div
                    aria-hidden
                    className="mb-1 flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground"
                  >
                    {participantInitials(name)}
                  </div>
                ))}
              <div
                className={cn(
                  "flex max-w-[70%] flex-col gap-0.5",
                  isMine ? "items-end" : "items-start",
                )}
              >
                <ChatMessageContent
                  message={{
                    kind: msg.kind,
                    body: msg.body,
                    attachmentUrl: msg.attachment?.url,
                    durationMs: msg.attachment?.durationMs,
                    pending: msg.optimistic,
                    deleted,
                  }}
                  mine={isMine}
                  labels={bubbleLabels}
                  videoPlayer={
                    msg.kind === "video" && msg.attachment && !msg.optimistic ? (
                      <VideoMessageAnnotations
                        conversationId={conversationId}
                        message={msg}
                        currentUserId={currentUser.userId}
                        bus={annotationBus}
                      />
                    ) : undefined
                  }
                />
                <span className="px-1 text-[10px] text-muted-foreground">
                  {formatMessageTime(msg.createdAt, locale)}
                </span>
              </div>
              {actionable ? (
                <ChatMessageMenu
                  mine={isMine}
                  labels={safetyLabels}
                  className="mb-5 self-end"
                  onDelete={() => {
                    setActionError(null);
                    setDeleteTarget(msg.id);
                  }}
                  onReport={() => {
                    setActionError(null);
                    setReportTarget({ kind: "message", messageId: msg.id });
                  }}
                />
              ) : null}
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {canSend ? (
        <ChatComposerSession
          key={conversationId}
          labels={composerLabels}
          onSendText={sendText}
          onSendMedia={sendMedia}
        />
      ) : (
        <ChatBlockedNotice
          blockedByMe={blockedByMe}
          labels={safetyLabels}
          onUnblock={peerId ? unblock : undefined}
          pending={actionPending}
        />
      )}

      <ChatDeleteDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        onConfirm={confirmDelete}
        labels={safetyLabels}
        pending={actionPending}
        error={actionError}
      />
      <ChatReportDialog
        open={reportTarget !== null}
        onOpenChange={(open) => {
          if (!open) setReportTarget(null);
        }}
        target={reportTarget?.kind ?? "message"}
        onSubmit={submitReport}
        labels={safetyLabels}
        pending={actionPending}
        error={actionError}
        alreadyBlocked={blockedByMe}
      />
    </div>
  );
}
