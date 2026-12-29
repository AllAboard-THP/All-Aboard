"use client";

import type {
  ChatMessage,
  ConversationRequestFields,
  ConversationRequestState,
  ConversationSendBlocker,
  SharedContext,
} from "@allaboard/types";
import type { RecordedMedia } from "@allaboard/ui/hooks/media-recorder";
import { Button } from "@allaboard/ui/components/button";
import { cn } from "@allaboard/ui/lib/utils";
import { withWebmDuration } from "@allaboard/ui/lib/webm-duration";
import { attachmentKindFor, formatFileSize } from "@allaboard/ui/lib/chat-attachments";
import {
  ChatComposerSession,
  type ChatComposerLabels,
} from "@allaboard/ui/patterns/chat-composer";
import {
  ChatMessageContent,
  type ChatBubbleLabels,
} from "@allaboard/ui/patterns/chat-message-bubbles";
import {
  ChatMessageEditor,
  ChatReactionBar,
  ChatReplyBanner,
  ChatReplyQuote,
  ChatTypingIndicator,
  type ChatMessageExtrasLabels,
  type ChatReactionChoice,
  type ChatReplyView,
} from "@allaboard/ui/patterns/chat-message-extras";
import { ChatRequestNote, ChatRequestPanel } from "@allaboard/ui/patterns/chat-request";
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
import {
  Fragment,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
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
  MESSAGE_REQUEST_MAX_LENGTH,
  answerMessageRequest,
  parseRequestAcceptedEvent,
  requestContextKey,
} from "@/lib/chat-request-client";
import {
  CHAT_REACTION_EMOJIS,
  applyMessageDeletion,
  applyMessageEdit,
  applyReactionEvent,
  asDeletedMessage,
  blockChatUser,
  deleteChatMessage,
  editChatMessage,
  parseConversationReadEvent,
  parseConversationTypingEvent,
  parseMessageDeletedEvent,
  parseMessageReactionsEvent,
  parseMessageUpdatedEvent,
  replyExcerpt,
  reportInConversation,
  setChatReaction,
  unblockChatUser,
} from "@/lib/chat-safety-client";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";
import { APP_TIME_ZONE } from "@/lib/app-time-zone";
import { formatDay } from "@/lib/format-datetime";
import { buildConversationWsUrl } from "@/lib/public-api-url";
import { stripImageMetadata } from "@/lib/chat-image-upload";
import { fetchLatestMessages, fetchOlderMessages, prependOlder } from "@/lib/chat-search-client";
import { Link } from "@/i18n/navigation";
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
  /** What the conversation is about, as in the inbox. */
  topic?: string;
  /** Way back to the inbox, on a phone. */
  back?: ReactNode;
  /** #241: the other participant, for report and block. */
  peerId?: string;
  blockedByMe?: boolean;
  canSend?: boolean;
  /** connections.md, slice 1: a stranger's request to the viewer, waiting or ignored. */
  requestState?: ConversationRequestState;
  requestContext?: SharedContext;
  /** `request_pending`: the viewer wrote once and waits for an answer. */
  sendBlocker?: ConversationSendBlocker;
  /** The viewer's next message is a request: text only, 500 characters. */
  nextMessageIsRequest?: boolean;
  /** #241 lot 2: the other participant's read marker, for "Seen". */
  peerLastReadAt?: string;
  /** #241 lot 3: open on this message (search hit) instead of the bottom. */
  focusMessageId?: string;
  /** #241 lot 3: older messages can be loaded above. */
  hasOlder?: boolean;
  /** #241 lot 3: a search window that stops before the newest messages. */
  hasNewer?: boolean;
};

/** How long "typing…" stays after the last event (#241 lot 2). */
const TYPING_VISIBLE_MS = 5_000;
/** At most one typing frame sent in this window (the API relays one per 3 s). */
const TYPING_SEND_INTERVAL_MS = 2_500;

type ReportTarget = { kind: "message"; messageId: string } | { kind: "person" };

function hasCode(error: unknown, code: string): boolean {
  return error instanceof ApiRequestError && error.code === code;
}

function isBlockedError(error: unknown): boolean {
  return hasCode(error, "blocked");
}

type DisplayMessage = ChatMessage & { optimistic?: boolean };
/** Applying a change twice gives the same list as applying it once. */
type MessagesChange = (messages: DisplayMessage[]) => DisplayMessage[];

function formatMessageTime(iso: string, locale: AppLocale): string {
  const bcp47 = locale === "fr" ? "fr-FR" : "en-US";
  return new Date(iso).toLocaleTimeString(bcp47, {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: APP_TIME_ZONE,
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

/**
 * The messages of the latest page that are not on screen. Older ones than those
 * on screen are left to "load older": a search window can start later than the
 * latest page.
 */
function missedMessages(shown: DisplayMessage[], latestPage: ChatMessage[]): ChatMessage[] {
  const shownIds = new Set(shown.map((message) => message.id));
  const firstShown = latestPage.findIndex((message) => shownIds.has(message.id));
  return latestPage.slice(firstShown + 1).filter((message) => !shownIds.has(message.id));
}

function sameReactions(a: ChatMessage["reactions"] = [], b: ChatMessage["reactions"] = []): boolean {
  return (
    a.length === b.length &&
    a.every((r, i) => r.emoji === b[i]!.emoji && r.count === b[i]!.count && r.mine === b[i]!.mine)
  );
}

function sameQuote(a: ChatMessage["replyTo"], b: ChatMessage["replyTo"]): boolean {
  return a?.excerpt === b?.excerpt && a?.deleted === b?.deleted;
}

/**
 * Gives the messages on screen the text, quote, reactions and deletion they
 * have in the latest page. Returns the same array when nothing changed, so
 * that the list does not scroll. The rest stays: signed media URLs always
 * differ.
 */
function refreshShown(shown: DisplayMessage[], latestPage: ChatMessage[]): DisplayMessage[] {
  const latest = new Map(latestPage.map((message) => [message.id, message]));
  let changed = false;
  const next = shown.map((message) => {
    const fresh = latest.get(message.id);
    // A deletion is final.
    if (!fresh || message.deletedAt) return message;
    if (
      !fresh.deletedAt &&
      fresh.body === message.body &&
      fresh.editedAt === message.editedAt &&
      sameQuote(fresh.replyTo, message.replyTo) &&
      sameReactions(fresh.reactions, message.reactions)
    ) {
      return message;
    }
    changed = true;
    if (fresh.deletedAt) return asDeletedMessage(message, fresh.deletedAt);
    const { body, editedAt, replyTo, reactions } = fresh;
    return { ...message, body, editedAt, replyTo, reactions };
  });
  return changed ? next : shown;
}

/** Adds missed messages in sending order: newer ones may have come by socket. */
function addMissed(messages: DisplayMessage[], missed: ChatMessage[]): DisplayMessage[] {
  const all = missed.reduce(upsertMessage, messages);
  return [
    ...all
      .filter((m) => !m.optimistic)
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)),
    ...all.filter((m) => m.optimistic),
  ];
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

/** The quote on an optimistic reply, before the server sends the real excerpt. */
function optimisticReply(
  quoted: ChatMessage,
  currentUser: CurrentUser,
  peerDisplayName: string,
): NonNullable<ChatMessage["replyTo"]> {
  return {
    id: quoted.id,
    userId: quoted.userId,
    userName: quoted.userId === currentUser.userId ? currentUser.displayName : peerDisplayName,
    kind: quoted.kind,
    deleted: Boolean(quoted.deletedAt),
    excerpt: replyExcerpt(quoted.body),
  };
}

export function ChatThread({
  conversationId,
  initialMessages,
  currentUser,
  locale,
  peerDisplayName,
  peerAvatarUrl,
  topic,
  back,
  peerId,
  blockedByMe: initialBlockedByMe = false,
  canSend: initialCanSend = true,
  requestState: initialRequestState = "accepted",
  requestContext,
  sendBlocker: initialSendBlocker,
  nextMessageIsRequest: initialNextIsRequest = false,
  peerLastReadAt: initialPeerLastReadAt,
  focusMessageId,
  hasOlder: initialHasOlder = false,
  hasNewer: initialHasNewer = false,
}: Props) {
  const t = useTranslations("messages");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const [messages, setMessages] = useState<DisplayMessage[]>(initialMessages);
  const [blockedByMe, setBlockedByMe] = useState(initialBlockedByMe);
  const initialWaiting = initialSendBlocker === "request_pending";
  /** False while a block holds. Waiting for an answer is `waiting`. */
  const [canSend, setCanSend] = useState(initialCanSend || initialWaiting);
  const [requestState, setRequestState] = useState(initialRequestState);
  const [waiting, setWaiting] = useState(initialWaiting);
  const [nextIsRequest, setNextIsRequest] = useState(initialNextIsRequest);
  /** Moves on each change above, so that an older response does not undo it. */
  const requestVersionRef = useRef(0);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [actionPending, setActionPending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<DisplayMessage | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [peerLastReadAt, setPeerLastReadAt] = useState(initialPeerLastReadAt);
  const [peerTyping, setPeerTyping] = useState(false);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastTypingSentRef = useRef(0);
  const wsRef = useRef<WebSocket | null>(null);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const currentUserIdRef = useRef(currentUser.userId);
  currentUserIdRef.current = currentUser.userId;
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
    image: t("previewImage"),
    file: t("previewFile"),
    openImage: t("openImage"),
    openFile: t("openFile"),
    fileSize: (bytes) => formatFileSize(bytes, locale === "fr" ? "fr-FR" : "en-US"),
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

  const extrasLabels: ChatMessageExtrasLabels = {
    react: t("extrasReact"),
    reactionCount: (emoji, count) => t("extrasReactionCount", { emoji, count }),
    reply: t("extrasReply"),
    replyingTo: (name) => t("extrasReplyingTo", { name }),
    cancelReply: t("extrasCancelReply"),
    edit: t("extrasEdit"),
    edited: t("extrasEdited"),
    editSave: t("extrasEditSave"),
    editCancel: t("extrasEditCancel"),
    editLabel: t("extrasEditLabel"),
    seen: t("extrasSeen"),
    typing: (name) => t("extrasTyping", { name }),
    quoteVoice: t("previewVoice"),
    quoteVideo: t("previewVideo"),
    quoteImage: t("previewImage"),
    quoteFile: t("previewFile"),
    quoteDeleted: t("messageDeleted"),
  };

  function replyViewOf(message: DisplayMessage): ChatReplyView {
    return {
      authorName:
        message.userId === currentUser.userId ? currentUser.displayName : peerDisplayName,
      kind: message.kind,
      deleted: Boolean(message.deletedAt),
      ...(message.body ? { excerpt: message.body } : {}),
    };
  }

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
    attach: t("attach"),
    attachInvalidType: t("attachInvalidType"),
    attachTooLarge: t("attachTooLarge"),
    attachDropHint: t("attachDropHint"),
    attachPreviewImage: t("attachPreviewImage"),
  };

  useEffect(() => {
    setMessages(initialMessages);
  }, [conversationId, initialMessages]);

  useEffect(() => {
    setBlockedByMe(initialBlockedByMe);
    setCanSend(initialCanSend || initialWaiting);
  }, [conversationId, initialBlockedByMe, initialCanSend, initialWaiting]);

  const applyRequest = useCallback((fields: ConversationRequestFields) => {
    requestVersionRef.current += 1;
    setRequestState(fields.requestState ?? "accepted");
    setWaiting(fields.sendBlocker === "request_pending");
    setNextIsRequest(Boolean(fields.nextMessageIsRequest));
  }, []);

  useEffect(() => {
    applyRequest({
      requestState: initialRequestState,
      sendBlocker: initialSendBlocker,
      nextMessageIsRequest: initialNextIsRequest,
    });
  }, [applyRequest, conversationId, initialRequestState, initialSendBlocker, initialNextIsRequest]);

  useEffect(() => {
    setPeerLastReadAt(initialPeerLastReadAt);
    setReplyTo(null);
    setEditingId(null);
    setPeerTyping(false);
  }, [conversationId, initialPeerLastReadAt]);

  useEffect(() => () => clearTimeout(typingTimerRef.current), []);

  // #241 lot 3: a search hit opens on its message; later messages still
  // scroll to the bottom.
  const focusPendingRef = useRef(focusMessageId);
  const [hasOlder, setHasOlder] = useState(initialHasOlder);
  const [hasNewer, setHasNewer] = useState(initialHasNewer);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  /** Set while prepending: keep the reader's place instead of scrolling down. */
  const keepScrollRef = useRef<number | null>(null);
  const hasNewerRef = useRef(initialHasNewer);
  hasNewerRef.current = hasNewer;
  useEffect(() => {
    setHasOlder(initialHasOlder);
    setHasNewer(initialHasNewer);
    setOlderError(false);
  }, [conversationId, initialHasOlder, initialHasNewer]);
  useEffect(() => {
    focusPendingRef.current = focusMessageId;
  }, [conversationId, focusMessageId]);
  useEffect(() => {
    if (keepScrollRef.current !== null && listRef.current) {
      // Older messages were added above: stay on the same message.
      const list = listRef.current;
      list.scrollTop = list.scrollHeight - keepScrollRef.current;
      keepScrollRef.current = null;
      return;
    }
    const focus = focusPendingRef.current;
    if (focus) {
      focusPendingRef.current = undefined;
      const element = document.getElementById(`chat-message-${focus}`);
      if (element) {
        element.scrollIntoView({ behavior: "auto", block: "center" });
        element.dataset.highlight = "true";
        setTimeout(() => {
          delete element.dataset.highlight;
        }, 2_500);
        return;
      }
    }
    // "nearest" scrolls the list only: the page itself must not move.
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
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
    /** What the socket changed since the running `catchUp` sent its request. */
    let changesSinceRequest: MessagesChange[] | null = null;

    function applyChange(change: MessagesChange) {
      changesSinceRequest?.push(change);
      setMessages(change);
    }

    /**
     * Loads what happened before the socket opened: since the server render the
     * first time, since the connection was lost after that. The block state is
     * left out: no socket event carries it, and the API checks it on sending.
     * An answer to a request is not: the sender could not write again.
     */
    async function catchUp() {
      if (hasNewerRef.current) return;
      const changes: MessagesChange[] = [];
      changesSinceRequest = changes;
      const requestVersion = requestVersionRef.current;
      const page = await fetchLatestMessages(conversationId).catch(() => null);
      // A later opening sent its own request.
      if (disposed || changesSinceRequest !== changes) return;
      changesSinceRequest = null;
      if (!page?.items) return;
      const { items, peerLastReadAt: readAt } = page;
      if (requestVersionRef.current === requestVersion) applyRequest(page);
      const missed = missedMessages(messagesRef.current, items);
      setMessages((prev) => {
        const refreshed = refreshShown(prev, items);
        const next = missed.length > 0 ? addMissed(refreshed, missed) : refreshed;
        // The response can be older than these changes: apply them again.
        return next === prev ? prev : changes.reduce((list, change) => change(list), next);
      });
      if (readAt) {
        setPeerLastReadAt((prev) =>
          prev && Date.parse(prev) >= Date.parse(readAt) ? prev : readAt,
        );
      }
      // Sent after the thread was marked read, and now on screen.
      if (missed.some((message) => message.userId !== currentUserIdRef.current)) {
        markConversationRead(conversationId).catch(() => undefined);
      }
    }

    async function connect() {
      if (disposed) return;
      try {
        const { token, apiBaseUrl } = await fetchConversationWsToken(conversationId);
        if (disposed) return;
        const url = buildConversationWsUrl(conversationId, token, apiBaseUrl);
        ws = new WebSocket(url);
        wsRef.current = ws;

        ws.onopen = () => {
          void catchUp();
        };

        ws.onmessage = (event) => {
          try {
            const payload: unknown = JSON.parse(String(event.data));
            const message = parseChatWsMessage(payload);
            if (message) {
              // A search window that stops before the newest messages: do not
              // append after a gap, the banner points to the latest instead.
              if (!hasNewerRef.current) {
                applyChange((prev) => upsertMessage(prev, message));
              }
              // A new message from the other person ends their typing, and
              // while the thread is open it counts as read (#241 "Seen").
              if (message.userId !== currentUserIdRef.current) {
                setPeerTyping(false);
                markConversationRead(conversationId).catch(() => undefined);
              }
              return;
            }
            const updated = parseMessageUpdatedEvent(payload);
            if (updated) {
              applyChange((prev) => applyMessageEdit(prev, updated.item));
              return;
            }
            const reactions = parseMessageReactionsEvent(payload);
            if (reactions) {
              applyChange((prev) =>
                prev.map((m) =>
                  m.id === reactions.messageId
                    ? {
                        ...m,
                        reactions: applyReactionEvent(
                          m.reactions,
                          reactions,
                          currentUserIdRef.current,
                        ),
                      }
                    : m,
                ),
              );
              return;
            }
            const read = parseConversationReadEvent(payload);
            if (read) {
              if (read.userId !== currentUserIdRef.current) {
                setPeerLastReadAt(read.lastReadAt);
              }
              return;
            }
            // Accepted, by either of them: "Seen" and the inbox change too.
            if (parseRequestAcceptedEvent(payload)) {
              applyRequest({});
              routerRef.current.refresh();
              return;
            }
            const typing = parseConversationTypingEvent(payload);
            if (typing) {
              if (typing.userId !== currentUserIdRef.current) {
                setPeerTyping(true);
                clearTimeout(typingTimerRef.current);
                typingTimerRef.current = setTimeout(
                  () => setPeerTyping(false),
                  TYPING_VISIBLE_MS,
                );
              }
              return;
            }
            // #241: a deleted message turns into its placeholder for both.
            const deleted = parseMessageDeletedEvent(payload);
            if (deleted) {
              applyChange((prev) =>
                applyMessageDeletion(prev, deleted.messageId, deleted.deletedAt),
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
      wsRef.current = null;
    };
  }, [annotationBus, applyRequest, conversationId]);

  /** A first message now waits for an answer; a message to a stranger who wrote accepts. */
  const afterSending = useCallback(() => {
    if (nextIsRequest) applyRequest({ sendBlocker: "request_pending" });
    else if (requestState !== "accepted") applyRequest({});
  }, [applyRequest, nextIsRequest, requestState]);

  const afterSendingFailed = useCallback(
    (error: unknown) => {
      if (isBlockedError(error)) setCanSend(false);
      if (hasCode(error, "request_pending")) applyRequest({ sendBlocker: "request_pending" });
      if (nextIsRequest && hasCode(error, "rate_limited")) toast.error(t("requestLimit"));
    },
    [applyRequest, nextIsRequest, t],
  );

  const sendText = useCallback(
    async (body: string) => {
      const requestConversationId = conversationId;
      const quoted = replyTo;
      const optimistic: DisplayMessage = {
        id: `opt-${Date.now()}`,
        kind: "text",
        body,
        ...(quoted ? { replyTo: optimisticReply(quoted, currentUser, peerDisplayName) } : {}),
        userId: currentUser.userId,
        userName: currentUser.displayName,
        avatarUrl: currentUser.avatarUrl,
        createdAt: new Date().toISOString(),
        type: "message",
        optimistic: true,
      };

      setMessages((prev) => [...prev, optimistic]);

      try {
        setReplyTo(null);
        const { item } = await sendChatMessage(conversationId, body, quoted?.id);
        if (conversationIdRef.current !== requestConversationId) return;
        setMessages((prev) => replaceOptimistic(prev, optimistic.id, item));
        afterSending();
        // Sent from a search window: show it with the latest messages.
        if (hasNewerRef.current) router.push(`/messages/${requestConversationId}`);
      } catch (error) {
        if (conversationIdRef.current === requestConversationId) {
          setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
          afterSendingFailed(error);
          if (quoted) setReplyTo(quoted);
        }
        throw error;
      }
    },
    [
      afterSending,
      afterSendingFailed,
      conversationId,
      currentUser,
      peerDisplayName,
      replyTo,
      router,
    ],
  );

  const sendMedia = useCallback(
    async (
      recording: RecordedMedia,
      caption: string,
      onProgress: (percent: number) => void,
    ) => {
      const requestConversationId = conversationId;
      const quoted = replyTo;
      const optimistic: DisplayMessage = {
        id: `opt-${Date.now()}`,
        kind: recording.kind,
        ...(quoted ? { replyTo: optimisticReply(quoted, currentUser, peerDisplayName) } : {}),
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
        setReplyTo(null);
        const blob = await withWebmDuration(recording.blob, recording.durationMs);
        const { item } = await sendChatMediaMessage(
          conversationId,
          buildChatMediaFormData(
            { ...recording, blob, ...(quoted ? { replyToMessageId: quoted.id } : {}) },
            caption,
          ),
          { onProgress },
        );
        if (conversationIdRef.current !== requestConversationId) return;
        setMessages((prev) => replaceOptimistic(prev, optimistic.id, item));
        afterSending();
        // Sent from a search window: show it with the latest messages.
        if (hasNewerRef.current) router.push(`/messages/${requestConversationId}`);
      } catch (error) {
        if (conversationIdRef.current === requestConversationId) {
          setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
          afterSendingFailed(error);
          if (quoted) setReplyTo(quoted);
        }
        throw error;
      }
    },
    [
      afterSending,
      afterSendingFailed,
      conversationId,
      currentUser,
      peerDisplayName,
      replyTo,
      router,
    ],
  );

  /** #241 lot 3: an image (metadata stripped first) or a PDF. */
  const sendFile = useCallback(
    async (file: File, caption: string, onProgress: (percent: number) => void) => {
      const kind = attachmentKindFor(file.type);
      if (!kind) throw new Error("invalid_type");
      const requestConversationId = conversationId;
      const quoted = replyTo;
      const localUrl =
        kind === "image" && typeof URL.createObjectURL === "function"
          ? URL.createObjectURL(file)
          : undefined;
      const optimistic: DisplayMessage = {
        id: `opt-${Date.now()}`,
        kind,
        ...(quoted ? { replyTo: optimisticReply(quoted, currentUser, peerDisplayName) } : {}),
        body: caption || undefined,
        attachment: {
          url: localUrl ?? "#",
          mimeType: file.type,
          sizeBytes: file.size,
          source: "upload",
          name: file.name,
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
        setReplyTo(null);
        const upload = kind === "image" ? await stripImageMetadata(file) : file;
        const { item } = await sendChatMediaMessage(
          conversationId,
          buildChatMediaFormData(
            {
              kind,
              blob: upload,
              mimeType: upload.type,
              source: "upload",
              fileName: file.name,
              ...(quoted ? { replyToMessageId: quoted.id } : {}),
            },
            caption,
          ),
          { onProgress },
        );
        if (conversationIdRef.current !== requestConversationId) return;
        setMessages((prev) => replaceOptimistic(prev, optimistic.id, item));
        afterSending();
        // Sent from a search window: show it with the latest messages.
        if (hasNewerRef.current) router.push(`/messages/${requestConversationId}`);
      } catch (error) {
        if (conversationIdRef.current === requestConversationId) {
          setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
          afterSendingFailed(error);
          if (quoted) setReplyTo(quoted);
        }
        throw error;
      } finally {
        if (localUrl) URL.revokeObjectURL(localUrl);
      }
    },
    [
      afterSending,
      afterSendingFailed,
      conversationId,
      currentUser,
      peerDisplayName,
      replyTo,
      router,
    ],
  );

  const sendTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastTypingSentRef.current < TYPING_SEND_INTERVAL_MS) return;
    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    lastTypingSentRef.current = now;
    socket.send(JSON.stringify({ type: "typing" }));
  }, []);

  async function saveEdit(messageId: string, body: string) {
    setActionPending(true);
    setEditError(null);
    try {
      const { item } = await editChatMessage(conversationId, messageId, body);
      setMessages((prev) => applyMessageEdit(prev, item));
      setEditingId(null);
    } catch (error) {
      setEditError(errorText(error));
      if (isBlockedError(error)) setCanSend(false);
    } finally {
      setActionPending(false);
    }
  }

  async function toggleReaction(message: DisplayMessage, emoji: ChatReactionChoice, on: boolean) {
    try {
      const { reactions } = await setChatReaction(conversationId, message.id, emoji, on);
      setMessages((prev) => prev.map((m) => (m.id === message.id ? { ...m, reactions } : m)));
    } catch (error) {
      toast.error(errorText(error));
      if (isBlockedError(error)) setCanSend(false);
    }
  }

  async function loadOlder() {
    const oldest = messages.find((m) => !m.optimistic);
    if (!oldest || loadingOlder) return;
    setLoadingOlder(true);
    setOlderError(false);
    try {
      const page = await fetchOlderMessages(conversationId, oldest.id);
      if (listRef.current) {
        keepScrollRef.current = listRef.current.scrollHeight - listRef.current.scrollTop;
      }
      setMessages((prev) => prependOlder(prev, page.items));
      setHasOlder(Boolean(page.hasOlder));
    } catch {
      setOlderError(true);
    } finally {
      setLoadingOlder(false);
    }
  }

  function jumpTo(messageId: string) {
    const element = document.getElementById(`chat-message-${messageId}`);
    if (!element) return;
    element.scrollIntoView({ behavior: "smooth", block: "center" });
    element.dataset.highlight = "true";
    setTimeout(() => {
      delete element.dataset.highlight;
    }, 1_500);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setActionPending(true);
    setActionError(null);
    try {
      const { item } = await deleteChatMessage(conversationId, deleteTarget);
      setMessages((prev) => applyMessageDeletion(prev, item.id, item.deletedAt!));
      // The request was taken back: another one can be written.
      if (waiting) applyRequest({ nextMessageIsRequest: true });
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

  async function answerRequest(status: "accepted" | "ignored") {
    setActionPending(true);
    try {
      await answerMessageRequest(conversationId, status);
      if (status === "accepted") applyRequest({});
      else router.push("/messages");
      router.refresh();
    } catch (error) {
      toast.error(errorText(error));
      // Answered from another tab: show where it stands.
      if (hasCode(error, "request_not_pending")) router.refresh();
    } finally {
      setActionPending(false);
    }
  }

  const peerAvatar = peerAvatarUrl?.trim() ? peerAvatarUrl.trim() : null;
  /** The stranger's message, to report it rather than the person. */
  const requestMessage = messages.find((m) => m.userId !== currentUser.userId && !m.deletedAt);

  // #241 lot 2: "Seen" under the viewer's last message the other person read.
  const seenMessageId = (() => {
    if (!peerLastReadAt) return null;
    const readUntil = new Date(peerLastReadAt).getTime();
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const m = messages[i]!;
      if (m.userId !== currentUser.userId || m.optimistic || m.deletedAt) continue;
      if (new Date(m.createdAt).getTime() <= readUntil) return m.id;
    }
    return null;
  })();

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="chat-thread">
      <header className="flex h-[4.5rem] shrink-0 items-center gap-3 border-b border-border bg-card px-5">
        {back}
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
            className="flex size-10 items-center justify-center rounded-full border border-arrival-line bg-accent text-sm font-[600] text-accent-foreground"
          >
            {participantInitials(peerDisplayName)}
          </div>
        )}
        <div className="min-w-0">
          <h2 className="text-subheading m-0 truncate text-foreground">
            {peerDisplayName}
          </h2>
          {topic ? (
            <p className="m-0 truncate text-meta text-muted-foreground">{topic}</p>
          ) : null}
        </div>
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
        ref={listRef}
        className="flex flex-1 flex-col gap-4 overflow-y-auto p-5 max-sm:px-4 [&>:first-child]:mt-auto"
        aria-label={t("threadMessagesAria")}
      >
        {hasOlder ? (
          <div className="flex flex-col items-center gap-1">
            <Button
              type="button"
              variant="quiet"
              size="sm"
              onClick={() => void loadOlder()}
              disabled={loadingOlder}
              data-testid="chat-load-older"
            >
              {loadingOlder ? t("loadingOlder") : t("loadOlder")}
            </Button>
            {olderError ? (
              <p role="alert" className="m-0 text-meta text-destructive">
                {t("loadOlderError")}
              </p>
            ) : null}
          </div>
        ) : null}
        {messages.map((msg, index) => {
          const day = formatDay(msg.createdAt, locale);
          const previous = messages[index - 1];
          const isMine = msg.userId === currentUser.userId;
          const avatar = isMine
            ? currentUser.avatarUrl?.trim() || null
            : peerAvatar;
          const name = isMine ? currentUser.displayName : peerDisplayName;
          const deleted = Boolean(msg.deletedAt);
          const actionable = !msg.optimistic && !deleted;
          // Until a request is accepted, it is read as it was sent.
          const interactive =
            actionable && canSend && !waiting && !nextIsRequest && requestState === "accepted";
          const editing = editingId === msg.id;

          return (
            <Fragment key={msg.id}>
              {!previous || formatDay(previous.createdAt, locale) !== day ? (
                <p
                  className="m-0 flex items-center gap-3 py-1 text-meta text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border"
                  data-testid="chat-day"
                >
                  {day}
                </p>
              ) : null}
              <div
                className={cn(
                  "reveal-scope flex items-start gap-2.5 rounded-lg transition-colors duration-500 data-[highlight=true]:bg-primary/10",
                  isMine ? "flex-row-reverse" : "flex-row",
                )}
                data-testid="chat-message"
                id={`chat-message-${msg.id}`}
              >
                {!isMine &&
                  (avatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={avatar}
                      alt={name}
                      className="mt-2 size-7 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <div
                      aria-hidden
                      className="mt-2 flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-[0.65rem] font-[600] text-accent-foreground"
                    >
                      {participantInitials(name)}
                    </div>
                  ))}
                <div
                  className={cn(
                    "flex max-w-[70%] flex-col gap-0.5 max-sm:max-w-[80%]",
                    isMine ? "items-end" : "items-start",
                  )}
                >
                  {msg.replyTo && !deleted ? (
                    <ChatReplyQuote
                      reply={{
                        authorName:
                          msg.replyTo.userId === currentUser.userId
                            ? currentUser.displayName
                            : msg.replyTo.userName,
                        kind: msg.replyTo.kind,
                        deleted: msg.replyTo.deleted,
                        ...(msg.replyTo.excerpt ? { excerpt: msg.replyTo.excerpt } : {}),
                      }}
                      labels={extrasLabels}
                      mine={isMine}
                      onJump={() => jumpTo(msg.replyTo!.id)}
                    />
                  ) : null}
                  {editing ? (
                    <ChatMessageEditor
                      initialBody={msg.body ?? ""}
                      labels={extrasLabels}
                      onSave={(body) => void saveEdit(msg.id, body)}
                      onCancel={() => {
                        setEditingId(null);
                        setEditError(null);
                      }}
                      pending={actionPending}
                      error={editError}
                    />
                  ) : (
                  <ChatMessageContent
                    message={{
                      kind: msg.kind,
                      body: msg.body,
                      attachmentUrl: msg.attachment?.url,
                      durationMs: msg.attachment?.durationMs,
                      attachmentName: msg.attachment?.name,
                      sizeBytes: msg.attachment?.sizeBytes,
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
                  )}
                  {msg.reactions?.length && !deleted ? (
                    <ChatReactionBar
                      reactions={msg.reactions}
                      labels={extrasLabels}
                      mine={isMine}
                      disabled={!interactive}
                      onToggle={(emoji, on) => void toggleReaction(msg, emoji, on)}
                    />
                  ) : null}
                  <span className="px-1 text-meta text-muted-foreground">
                    {formatMessageTime(msg.createdAt, locale)}
                    {msg.editedAt && !deleted ? (
                      <span data-testid="chat-message-edited">
                        {" · "}
                        {extrasLabels.edited}
                      </span>
                    ) : null}
                    {seenMessageId === msg.id ? (
                      <span data-testid="chat-message-seen">
                        {" · "}
                        {extrasLabels.seen}
                      </span>
                    ) : null}
                  </span>
                </div>
                {actionable && !editing ? (
                  <ChatMessageMenu
                    mine={isMine}
                    labels={safetyLabels}
                    className="reveal mt-2"
                    extras={
                      interactive
                        ? {
                            reactLabel: extrasLabels.react,
                            replyLabel: extrasLabels.reply,
                            editLabel: extrasLabels.edit,
                            reactions: CHAT_REACTION_EMOJIS,
                            myReactions: (msg.reactions ?? [])
                              .filter((r) => r.mine)
                              .map((r) => r.emoji),
                            onReact: (emoji, on) =>
                              void toggleReaction(msg, emoji as ChatReactionChoice, on),
                            onReply: () => setReplyTo(msg),
                            ...(isMine && msg.kind === "text"
                              ? {
                                  onEdit: () => {
                                    setEditError(null);
                                    setEditingId(msg.id);
                                  },
                                }
                              : {}),
                          }
                        : undefined
                    }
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
            </Fragment>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {hasNewer ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-card px-5 py-2.5 text-sm text-muted-foreground"
          data-testid="chat-newer-hidden"
        >
          <span>{t("newerHidden")}</span>
          <Link
            href={`/messages/${conversationId}`}
            className="link"
            data-testid="chat-go-latest"
          >
            {t("goToLatest")}
          </Link>
        </div>
      ) : null}

      {peerTyping ? (
        <ChatTypingIndicator name={peerDisplayName} labels={extrasLabels} />
      ) : null}

      {requestState !== "accepted" && canSend ? (
        <ChatRequestPanel
          title={t("requestTitle", { name: peerDisplayName })}
          context={
            requestContext
              ? t(requestContextKey(requestContext), { title: requestContext.title })
              : undefined
          }
          description={t(
            requestState === "ignored" ? "requestIgnoredDescription" : "requestDescription",
            { name: peerDisplayName },
          )}
          labels={{
            accept: t("requestAccept"),
            ignore: t("requestIgnore"),
            // The title names the person.
            block: t("requestBlock"),
            report: safetyLabels.reportMessage,
          }}
          onAccept={() => void answerRequest("accepted")}
          onIgnore={requestState === "pending" ? () => void answerRequest("ignored") : undefined}
          onReport={() => {
            setActionError(null);
            setReportTarget(
              requestMessage
                ? { kind: "message", messageId: requestMessage.id }
                : { kind: "person" },
            );
          }}
          onBlock={peerId ? () => void block() : undefined}
          pending={actionPending}
        />
      ) : null}

      {waiting && canSend ? (
        <ChatRequestNote testId="chat-request-waiting">
          {t("requestWaiting", { name: peerDisplayName })}
        </ChatRequestNote>
      ) : canSend ? (
        <ChatComposerSession
          key={conversationId}
          labels={composerLabels}
          onSendText={sendText}
          onSendMedia={sendMedia}
          onSendFile={nextIsRequest ? undefined : sendFile}
          textOnly={nextIsRequest}
          maxLength={nextIsRequest ? MESSAGE_REQUEST_MAX_LENGTH : undefined}
          onTyping={sendTyping}
          header={
            replyTo ? (
              <ChatReplyBanner
                // As it is now: it can be edited or deleted while the reply is written.
                reply={replyViewOf(messages.find((m) => m.id === replyTo.id) ?? replyTo)}
                labels={extrasLabels}
                onCancel={() => setReplyTo(null)}
              />
            ) : nextIsRequest ? (
              <ChatRequestNote>
                {t("requestFirstMessage", { name: peerDisplayName })}
              </ChatRequestNote>
            ) : null
          }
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
