"use client";

import { FileText, Mic, Monitor, Paperclip, Square, Video } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "../components/button";
import { Checkbox } from "../components/checkbox";
import {
  DEFAULT_SCREEN_AUDIO,
  MESSAGE_AUDIO_MAX_DURATION_MS,
  MESSAGE_SCREEN_MAX_DURATION_MS,
  MESSAGE_VIDEO_MAX_DURATION_MS,
  formatRecorderClock,
  type MediaCaptureStream,
  type MediaRecorderErrorCode,
  type MediaRecorderMode,
  type MediaRecorderPhase,
  type RecordedMedia,
  type RecorderAudioWarning,
  type ScreenAudioOptions,
} from "../hooks/media-recorder";
import { useMediaRecorder } from "../hooks/use-media-recorder";
import {
  CHAT_ATTACHMENT_ACCEPT,
  attachmentKindFor,
  formatFileSize,
  validateChatAttachment,
  type ChatAttachmentKind,
} from "../lib/chat-attachments";
import { cn } from "../lib/utils";
import {
  mediaRecorderErrorText,
  type MediaRecorderPanelLabels,
} from "./media-recorder-panel";

export type ChatComposerPhase = MediaRecorderPhase | "uploading";

export type ChatComposerLabels = {
  send: string;
  sendPending: string;
  sendLabel: string;
  sendPlaceholder: string;
  sendError: string;
  retry: string;
  uploadProgress: string;
  captionPlaceholder: string;
  microphone: string;
  camera: string;
  screen: string;
  stop: string;
  discard: string;
  livePreview: string;
  previewAudio: string;
  previewVideo: string;
  remaining: string;
  permissionDenied: string;
  insecureContext: string;
  notSupported: string;
  fileTooLarge: string;
  noData: string;
  screenUnsupported: string;
  screenSetupTitle: string;
  screenMicrophone: string;
  screenSound: string;
  startScreen: string;
  cancel: string;
  audioMicrophoneUnavailable: string;
  audioScreenUnavailable: string;
  audioSilent: string;
  /** #241 lot 3: images and PDF. */
  attach: string;
  attachInvalidType: string;
  attachTooLarge: string;
  attachDropHint: string;
  attachPreviewImage: string;
};

export const chatComposerLabelsFr: ChatComposerLabels = {
  send: "Envoyer",
  sendPending: "Envoi…",
  sendLabel: "Votre message",
  sendPlaceholder: "Écrire un message…",
  sendError: "Le message n’a pas pu être envoyé. Réessayez.",
  retry: "Réessayer",
  uploadProgress: "Envoi du message",
  captionPlaceholder: "Ajouter une légende…",
  microphone: "Micro",
  camera: "Caméra",
  screen: "Écran",
  stop: "Arrêter",
  discard: "Annuler",
  livePreview: "Aperçu en direct",
  previewAudio: "Aperçu du message vocal",
  previewVideo: "Aperçu de la vidéo",
  remaining: "Temps restant",
  permissionDenied: "Accès au micro ou à la caméra refusé.",
  insecureContext: "L’enregistrement nécessite une connexion sécurisée (HTTPS).",
  notSupported: "Ce navigateur ne peut pas enregistrer ce message.",
  fileTooLarge: "Le fichier dépasse la taille maximale autorisée.",
  noData: "Aucun son ni image n’a été enregistré.",
  screenUnsupported:
    "La capture d’écran n’est pas disponible sur ce navigateur. C’est souvent le cas sur Safari mobile.",
  screenSetupTitle: "Enregistrer l’écran",
  screenMicrophone: "Micro (votre voix)",
  screenSound: "Son de l’écran",
  startScreen: "Choisir l’écran à partager",
  cancel: "Annuler",
  audioMicrophoneUnavailable:
    "Micro indisponible : l’enregistrement continue sans votre voix.",
  audioScreenUnavailable:
    "Ce navigateur ne partage pas le son de cet écran : seul le micro est enregistré.",
  audioSilent: "Aucun son n’est enregistré.",
  attach: "Joindre une image ou un PDF",
  attachInvalidType: "Seuls les images (PNG, JPEG, WebP, GIF) et les PDF sont acceptés.",
  attachTooLarge: "Le fichier dépasse 10 Mo.",
  attachDropHint: "Déposez l’image ou le PDF ici",
  attachPreviewImage: "Aperçu de l’image",
};

/** #241 lot 3: a picked image or PDF waiting to be sent. */
export type ChatPendingAttachment = {
  kind: ChatAttachmentKind;
  name: string;
  sizeBytes: number;
  /** Object URL, images only. */
  previewUrl?: string;
};

export function audioWarningText(
  warning: RecorderAudioWarning,
  labels: ChatComposerLabels,
): string {
  switch (warning) {
    case "microphone_unavailable":
      return labels.audioMicrophoneUnavailable;
    case "screen_audio_unavailable":
      return labels.audioScreenUnavailable;
    case "silent":
      return labels.audioSilent;
  }
}

export type ChatComposerProps = {
  labels: ChatComposerLabels;
  phase: ChatComposerPhase;
  mode: MediaRecorderMode | null;
  remainingMs: number;
  error: MediaRecorderErrorCode | null;
  recording: RecordedMedia | null;
  liveStream?: MediaCaptureStream | null;
  screenCaptureSupported: boolean;
  /** Screen recording setup step: the sound sources, or null when closed. */
  screenSetup?: ScreenAudioOptions | null;
  audioWarning?: RecorderAudioWarning | null;
  input: string;
  caption: string;
  uploadProgress: number;
  uploadError: string | null;
  textError: string | null;
  sendingText: boolean;
  onInputChange: (value: string) => void;
  onCaptionChange: (value: string) => void;
  onSubmitText: () => void;
  onStart: (mode: MediaRecorderMode) => void;
  onScreenSetupChange?: (next: ScreenAudioOptions) => void;
  onConfirmScreen?: () => void;
  onCancelScreen?: () => void;
  onStop: () => void;
  onDiscard: () => void;
  onSendMedia: () => void;
  /** #241 lot 3: shows the paperclip button. */
  onAttach?: () => void;
  /** Files pasted in the text field. */
  onPasteFiles?: (files: File[]) => void;
  /** A picked image or PDF: replaces the text row until sent or discarded. */
  attachment?: ChatPendingAttachment | null;
  /** Hides the microphone, camera and screen buttons (first message to a stranger). */
  textOnly?: boolean;
  /** Longest text accepted. Shows a count. */
  maxLength?: number;
  className?: string;
};

function toRecorderLabels(labels: ChatComposerLabels): MediaRecorderPanelLabels {
  return {
    microphone: labels.microphone,
    camera: labels.camera,
    screen: labels.screen,
    stop: labels.stop,
    discard: labels.discard,
    accept: labels.send,
    livePreview: labels.livePreview,
    previewAudio: labels.previewAudio,
    previewVideo: labels.previewVideo,
    remaining: labels.remaining,
    permissionDenied: labels.permissionDenied,
    insecureContext: labels.insecureContext,
    notSupported: labels.notSupported,
    fileTooLarge: labels.fileTooLarge,
    noData: labels.noData,
    screenUnsupported: labels.screenUnsupported,
  };
}

export function ChatComposer({
  labels,
  phase,
  mode,
  remainingMs,
  error,
  recording,
  liveStream = null,
  screenCaptureSupported,
  screenSetup = null,
  audioWarning = null,
  input,
  caption,
  uploadProgress,
  uploadError,
  textError,
  sendingText,
  onInputChange,
  onCaptionChange,
  onSubmitText,
  onStart,
  onScreenSetupChange,
  onConfirmScreen,
  onCancelScreen,
  onStop,
  onDiscard,
  onSendMedia,
  onAttach,
  onPasteFiles,
  attachment = null,
  textOnly = false,
  maxLength,
  className,
}: ChatComposerProps) {
  const showIdleRow =
    (phase === "idle" || phase === "error") && !screenSetup && !attachment;
  const showVideoPreview = phase === "recording" && mode !== "microphone";
  const busy = sendingText || phase === "uploading";
  const alertMessage =
    uploadError ??
    textError ??
    (phase === "error" && error
      ? mediaRecorderErrorText(
          error,
          toRecorderLabels(labels),
          mode,
          screenCaptureSupported,
        )
      : null);

  return (
    <div
      data-slot="chat-composer"
      data-phase={phase}
      aria-busy={phase === "uploading" || sendingText}
      className={cn("flex w-full flex-col gap-3 border-t border-border bg-card px-5 py-4", className)}
    >
      {alertMessage ? (
        <p role="alert" className="text-sm text-destructive">
          {alertMessage}
        </p>
      ) : null}

      {screenSetup && (phase === "idle" || phase === "error") ? (
        <ScreenSetup
          labels={labels}
          value={screenSetup}
          onChange={onScreenSetupChange}
          onConfirm={onConfirmScreen}
          onCancel={onCancelScreen}
        />
      ) : null}

      {phase === "recording" && audioWarning ? (
        <p
          role="status"
          data-testid="chat-audio-warning"
          className="m-0 text-sm text-muted-foreground"
        >
          {audioWarningText(audioWarning, labels)}
        </p>
      ) : null}

      {showVideoPreview ? (
        liveStream ? (
          <LivePreview stream={liveStream} label={labels.livePreview} />
        ) : (
          <div className="flex aspect-video w-full max-w-sm items-center justify-center rounded-lg bg-muted text-sm text-muted-foreground">
            {labels.livePreview}
          </div>
        )
      ) : null}

      {phase === "recording" ? (
        <div className="flex items-center gap-3">
          <p
            role="timer"
            aria-label={`${labels.remaining} ${formatRecorderClock(remainingMs)}`}
            className="font-mono text-2xl tabular-nums tracking-tight"
          >
            {formatRecorderClock(remainingMs)}
          </p>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={onStop}
            data-testid="chat-stop-recording"
          >
            <Square />
            {labels.stop}
          </Button>
        </div>
      ) : null}

      {attachment ? (
        <div className="flex max-w-md flex-col gap-2" data-testid="chat-attachment-preview">
          <AttachmentPreview attachment={attachment} labels={labels} />
          <label className="sr-only" htmlFor="chat-attachment-caption">
            {labels.captionPlaceholder}
          </label>
          <input
            id="chat-attachment-caption"
            type="text"
            value={caption}
            onChange={(event) => onCaptionChange(event.target.value)}
            placeholder={labels.captionPlaceholder}
            disabled={phase === "uploading"}
            data-testid="chat-caption-input"
            className="field w-full px-3 py-2 text-[0.95rem]"
          />
          {phase !== "uploading" ? (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onDiscard}
                data-testid="chat-discard-attachment"
              >
                {labels.discard}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={onSendMedia}
                data-testid="chat-send-attachment"
              >
                {uploadError ? labels.retry : labels.send}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {!attachment && (phase === "preview" || phase === "uploading") ? (
        recording ? (
          <div className="flex max-w-md flex-col gap-2">
            <PreviewMedia recording={recording} labels={labels} />
            <label className="sr-only" htmlFor="chat-caption-input">
              {labels.captionPlaceholder}
            </label>
            <input
              id="chat-caption-input"
              type="text"
              value={caption}
              onChange={(event) => onCaptionChange(event.target.value)}
              placeholder={labels.captionPlaceholder}
              disabled={phase === "uploading"}
              data-testid="chat-caption-input"
              className="field w-full px-3 py-2 text-[0.95rem]"
            />
          </div>
        ) : null
      ) : null}

      {phase === "uploading" ? (
        <UploadProgress labels={labels} progress={uploadProgress} />
      ) : null}

      {phase === "preview" ? (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onDiscard}
            data-testid="chat-discard-recording"
          >
            {labels.discard}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={onSendMedia}
            disabled={!recording}
            data-testid="chat-send-media"
          >
            {uploadError ? labels.retry : labels.send}
          </Button>
        </div>
      ) : null}

      {showIdleRow ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy) {
              onSubmitText();
            }
          }}
          className="flex flex-wrap items-center gap-x-3 gap-y-1.5"
        >
          {textOnly ? null : (
            <div className="-ml-2.5 flex items-center max-sm:basis-full">
              <CaptureButton
                label={labels.microphone}
                limitMs={MESSAGE_AUDIO_MAX_DURATION_MS}
                testId="chat-record-microphone"
                disabled={busy}
                onClick={() => onStart("microphone")}
              >
                <Mic className="size-[1.125rem]" />
              </CaptureButton>
              <CaptureButton
                label={labels.camera}
                limitMs={MESSAGE_VIDEO_MAX_DURATION_MS}
                testId="chat-record-camera"
                disabled={busy}
                onClick={() => onStart("camera")}
              >
                <Video className="size-[1.125rem]" />
              </CaptureButton>
              <CaptureButton
                label={labels.screen}
                limitMs={MESSAGE_SCREEN_MAX_DURATION_MS}
                testId="chat-record-screen"
                disabled={busy || !screenCaptureSupported}
                title={screenCaptureSupported ? undefined : labels.screenUnsupported}
                onClick={() => onStart("screen")}
              >
                <Monitor className="size-[1.125rem]" />
              </CaptureButton>
              {onAttach ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={busy}
                  title={labels.attach}
                  aria-label={labels.attach}
                  data-testid="chat-attach"
                  onClick={onAttach}
                >
                  <Paperclip className="size-[1.125rem]" />
                </Button>
              ) : null}
            </div>
          )}
          <label className="sr-only" htmlFor="chat-message-input">
            {labels.sendLabel}
          </label>
          <input
            id="chat-message-input"
            type="text"
            value={input}
            onChange={(event) => onInputChange(event.target.value)}
            onPaste={(event) => {
              const files = Array.from(event.clipboardData?.files ?? []);
              if (files.length > 0 && onPasteFiles) {
                event.preventDefault();
                onPasteFiles(files);
              }
            }}
            placeholder={labels.sendPlaceholder}
            disabled={busy}
            maxLength={maxLength}
            data-testid="chat-message-input"
            className="field h-10 min-w-0 flex-1 px-3 text-[0.95rem]"
          />
          {maxLength ? (
            <span
              className="text-meta tabular-nums text-muted-foreground"
              data-testid="chat-composer-count"
            >
              {input.length} / {maxLength}
            </span>
          ) : null}
          <Button
            type="submit"
            size="default"
            disabled={busy || input.trim().length === 0}
            data-testid="chat-send-button"
          >
            {sendingText ? labels.sendPending : labels.send}
          </Button>
        </form>
      ) : null}
    </div>
  );
}

function AttachmentPreview({
  attachment,
  labels,
}: {
  attachment: ChatPendingAttachment;
  labels: ChatComposerLabels;
}) {
  if (attachment.kind === "image" && attachment.previewUrl) {
    return (
      <img
        src={attachment.previewUrl}
        alt={labels.attachPreviewImage}
        className="max-h-48 w-auto max-w-full rounded-lg border border-border object-contain"
      />
    );
  }
  return (
    <div className="flex items-center gap-3 rounded-lg border border-border p-2 text-sm">
      <FileText className="size-8 shrink-0 text-muted-foreground" aria-hidden />
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium">{attachment.name}</span>
        <span className="text-meta text-muted-foreground">
          {formatFileSize(attachment.sizeBytes)}
        </span>
      </span>
    </div>
  );
}

function ScreenSetup({
  labels,
  value,
  onChange,
  onConfirm,
  onCancel,
}: {
  labels: ChatComposerLabels;
  value: ScreenAudioOptions;
  onChange?: (next: ScreenAudioOptions) => void;
  onConfirm?: () => void;
  onCancel?: () => void;
}) {
  return (
    <fieldset
      data-testid="chat-screen-setup"
      className="m-0 flex max-w-md flex-col gap-3 rounded-lg border border-border p-3"
    >
      <legend className="px-1 text-sm font-medium">
        {labels.screenSetupTitle}{" "}
        <span className="font-normal tabular-nums text-muted-foreground">
          ({formatRecorderClock(MESSAGE_SCREEN_MAX_DURATION_MS)})
        </span>
      </legend>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={value.microphone}
          onCheckedChange={(checked) =>
            onChange?.({ ...value, microphone: checked === true })
          }
          data-testid="chat-screen-microphone"
        />
        {labels.screenMicrophone}
      </label>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={value.screenAudio}
          onCheckedChange={(checked) =>
            onChange?.({ ...value, screenAudio: checked === true })
          }
          data-testid="chat-screen-sound"
        />
        {labels.screenSound}
      </label>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          onClick={onConfirm}
          data-testid="chat-start-screen"
        >
          <Monitor className="size-[1.125rem]" />
          {labels.startScreen}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          {labels.cancel}
        </Button>
      </div>
    </fieldset>
  );
}

function CaptureButton({
  label,
  limitMs,
  testId,
  disabled,
  title,
  onClick,
  children,
}: {
  label: string;
  limitMs: number;
  testId: string;
  disabled?: boolean;
  title?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  const limit = formatRecorderClock(limitMs);
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      disabled={disabled}
      title={title ?? `${label} (${limit})`}
      aria-label={label}
      data-testid={testId}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function UploadProgress({
  labels,
  progress,
}: {
  labels: ChatComposerLabels;
  progress: number;
}) {
  const safe = Math.min(100, Math.max(0, Math.round(progress)));
  return (
    <div className="flex max-w-md flex-col gap-1">
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={safe}
        aria-label={labels.uploadProgress}
        data-testid="chat-upload-progress"
        className="h-1.5 overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full bg-primary" style={{ width: `${safe}%` }} />
      </div>
      <p className="m-0 text-meta text-muted-foreground">
        {labels.sendPending} {safe}%
      </p>
    </div>
  );
}

function LivePreview({
  stream,
  label,
}: {
  stream: MediaCaptureStream;
  label: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    element.srcObject = stream as MediaStream;
    return () => {
      element.srcObject = null;
    };
  }, [stream]);

  return (
    <video
      ref={ref}
      aria-label={label}
      autoPlay
      muted
      playsInline
      className="aspect-video w-full max-w-sm rounded-lg bg-muted object-cover"
    />
  );
}

function PreviewMedia({
  recording,
  labels,
}: {
  recording: RecordedMedia;
  labels: ChatComposerLabels;
}) {
  if (recording.kind === "audio") {
    return (
      <audio
        controls
        src={recording.previewUrl}
        aria-label={labels.previewAudio}
        className="w-full"
      />
    );
  }

  return (
    <video
      controls
      playsInline
      src={recording.previewUrl}
      aria-label={labels.previewVideo}
      className="aspect-video w-full rounded-lg bg-muted"
    />
  );
}

/** Wires recording to the composer. Capture starts only after a button press. */
export function ChatComposerSession({
  labels,
  onSendText,
  onSendMedia,
  header,
  onTyping,
  onSendFile,
  textOnly,
  maxLength,
  className,
}: {
  labels: ChatComposerLabels;
  /** No recording, for a first message to a stranger. Leave `onSendFile` out too. */
  textOnly?: boolean;
  /** Longest text accepted. Shows a count. */
  maxLength?: number;
  /**
   * #241 lot 3: sends a picked, pasted or dropped image or PDF. Without it,
   * the composer offers no attachment.
   */
  onSendFile?: (
    file: File,
    caption: string,
    onProgress: (percent: number) => void,
  ) => Promise<void>;
  /** Shown above the composer, e.g. the message being replied to (#241). */
  header?: ReactNode;
  /** Called on each keystroke in the text field (#241 "typing"). */
  onTyping?: () => void;
  onSendText: (body: string) => Promise<void>;
  onSendMedia: (
    recording: RecordedMedia,
    caption: string,
    onProgress: (percent: number) => void,
  ) => Promise<void>;
  className?: string;
}) {
  const recorder = useMediaRecorder();
  const [screenSetup, setScreenSetup] = useState<ScreenAudioOptions | null>(
    null,
  );
  const [input, setInput] = useState("");
  const [caption, setCaption] = useState("");
  const [sendingText, setSendingText] = useState(false);
  const [textError, setTextError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [pendingFile, setPendingFile] = useState<{
    file: File;
    attachment: ChatPendingAttachment;
  } | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(
    () => () => {
      if (pendingFile?.attachment.previewUrl) {
        URL.revokeObjectURL(pendingFile.attachment.previewUrl);
      }
    },
    [pendingFile],
  );

  const phase: ChatComposerPhase = uploading ? "uploading" : recorder.phase;
  const canAttach =
    Boolean(onSendFile) && !uploading && recorder.phase !== "recording" && recorder.phase !== "preview";

  function pickFile(file: File | undefined) {
    if (!file || !onSendFile) return;
    const error = validateChatAttachment(file);
    if (error) {
      setUploadError(error === "invalid_type" ? labels.attachInvalidType : labels.attachTooLarge);
      return;
    }
    const kind = attachmentKindFor(file.type)!;
    setUploadError(null);
    setTextError(null);
    setPendingFile({
      file,
      attachment: {
        kind,
        name: file.name,
        sizeBytes: file.size,
        ...(kind === "image" && typeof URL.createObjectURL === "function"
          ? { previewUrl: URL.createObjectURL(file) }
          : {}),
      },
    });
  }

  async function submitFile() {
    if (!pendingFile || !onSendFile || uploading) return;
    setUploading(true);
    setUploadProgress(0);
    setUploadError(null);
    try {
      await onSendFile(pendingFile.file, caption.trim(), setUploadProgress);
      setCaption("");
      setPendingFile(null);
    } catch {
      setUploadError(labels.sendError);
    } finally {
      setUploading(false);
    }
  }

  async function submitText() {
    const body = input.trim();
    if (
      !body ||
      sendingText ||
      uploading ||
      recorder.phase === "recording" ||
      recorder.phase === "preview"
    ) {
      return;
    }
    const previous = input;
    setInput("");
    setSendingText(true);
    setTextError(null);
    try {
      await onSendText(body);
    } catch {
      setInput(previous);
      setTextError(labels.sendError);
    } finally {
      setSendingText(false);
    }
  }

  async function submitMedia() {
    const recording = recorder.recording;
    if (!recording || uploading) {
      return;
    }
    setUploading(true);
    setUploadProgress(0);
    setUploadError(null);
    try {
      await onSendMedia(recording, caption.trim(), setUploadProgress);
      setCaption("");
      recorder.discard();
    } catch {
      setUploadError(labels.sendError);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div
      className="relative"
      data-dragging={dragging || undefined}
      onDragOver={(event) => {
        if (!canAttach || !event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        setDragging(false);
      }}
      onDrop={(event) => {
        if (!canAttach) return;
        event.preventDefault();
        setDragging(false);
        pickFile(event.dataTransfer.files[0]);
      }}
    >
    {header}
    {onSendFile ? (
      <input
        ref={fileInputRef}
        type="file"
        accept={CHAT_ATTACHMENT_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        data-testid="chat-attach-input"
        onChange={(event) => {
          pickFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
    ) : null}
    {dragging ? (
      <div
        className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-lg border border-dashed border-primary bg-background/85 text-sm font-medium"
        data-testid="chat-drop-hint"
      >
        {labels.attachDropHint}
      </div>
    ) : null}
    <ChatComposer
      labels={labels}
      phase={phase}
      mode={recorder.mode}
      remainingMs={recorder.remainingMs}
      error={recorder.error}
      recording={recorder.recording}
      liveStream={recorder.liveStream}
      screenCaptureSupported={recorder.screenCaptureSupported}
      screenSetup={screenSetup}
      audioWarning={recorder.audioWarning}
      input={input}
      caption={caption}
      uploadProgress={uploadProgress}
      uploadError={uploadError}
      textError={textError}
      sendingText={sendingText}
      onInputChange={(value) => {
        setInput(value);
        if (value.trim()) onTyping?.();
      }}
      onCaptionChange={setCaption}
      onSubmitText={() => {
        void submitText();
      }}
      onStart={(mode) => {
        setTextError(null);
        setUploadError(null);
        if (mode === "screen") {
          // Sound sources are picked first. The share starts on the next click,
          // which the browser needs as a user gesture.
          setScreenSetup(DEFAULT_SCREEN_AUDIO);
          return;
        }
        void recorder.start(mode);
      }}
      onScreenSetupChange={setScreenSetup}
      onConfirmScreen={() => {
        const audio = screenSetup ?? DEFAULT_SCREEN_AUDIO;
        setScreenSetup(null);
        void recorder.start("screen", audio);
      }}
      onCancelScreen={() => setScreenSetup(null)}
      onStop={recorder.stop}
      onDiscard={() => {
        setCaption("");
        setUploadError(null);
        if (pendingFile) {
          setPendingFile(null);
          return;
        }
        recorder.discard();
      }}
      onSendMedia={() => {
        void (pendingFile ? submitFile() : submitMedia());
      }}
      attachment={pendingFile?.attachment ?? null}
      onAttach={canAttach ? () => fileInputRef.current?.click() : undefined}
      onPasteFiles={canAttach ? (files) => pickFile(files[0]) : undefined}
      textOnly={textOnly}
      maxLength={maxLength}
      className={className}
    />
    </div>
  );
}
