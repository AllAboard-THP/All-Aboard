"use client";

import { FileText } from "lucide-react";
import type { ReactNode } from "react";

import { formatRecorderClock } from "../hooks/media-recorder";
import { formatFileSize } from "../lib/chat-attachments";
import { typeset } from "../lib/typeset";
import { cn } from "../lib/utils";

export type ChatBubbleLabels = {
  voiceMessage: string;
  videoMessage: string;
  sending: string;
  duration: string;
  /** #241: placeholder of a deleted message. */
  deleted: string;
  /** #241 lot 3: images and PDF. */
  image: string;
  file: string;
  openImage: string;
  openFile: string;
  fileSize: (bytes: number) => string;
};

export const chatBubbleLabelsFr: ChatBubbleLabels = {
  voiceMessage: "Message vocal",
  videoMessage: "Message vidéo",
  sending: "Envoi…",
  duration: "Durée",
  deleted: "Message supprimé",
  image: "Image",
  file: "PDF",
  openImage: "Ouvrir l’image en grand",
  openFile: "Ouvrir le PDF",
  fileSize: (bytes) => formatFileSize(bytes, "fr-FR"),
};

export type ChatRenderedMessage = {
  kind: "text" | "audio" | "video" | "image" | "file";
  /** Images and PDF: original name and size. */
  attachmentName?: string;
  sizeBytes?: number;
  body?: string;
  attachmentUrl?: string;
  durationMs?: number;
  posterUrl?: string;
  pending?: boolean;
  /** #241: the author deleted it; only the placeholder shows. */
  deleted?: boolean;
};

type BubbleFrame = {
  mine?: boolean;
  pending?: boolean;
  className?: string;
};

function textBubbleClass(mine: boolean | undefined, pending: boolean | undefined) {
  return cn(
    "rounded-lg border px-4 py-2.5 text-[0.95rem] leading-relaxed text-foreground",
    mine
      ? "rounded-tr-[0.2rem] border-arrival-edge bg-arrival-surface"
      : "rounded-tl-[0.2rem] border-border bg-card",
    pending && "opacity-70",
  );
}

function mediaBubbleClass(mine: boolean | undefined, pending: boolean | undefined) {
  return cn(
    "flex w-full min-w-56 flex-col gap-2 rounded-lg border px-3 py-2.5 text-sm text-foreground",
    mine
      ? "rounded-tr-[0.2rem] border-arrival-edge bg-arrival-surface"
      : "rounded-tl-[0.2rem] border-border bg-card",
    pending && "opacity-70",
  );
}

function PendingBadge({ label }: { label: string }) {
  return (
    <span className="text-xs font-medium text-muted-foreground">
      {label}
    </span>
  );
}

function DurationLabel({
  durationMs,
  label,
}: {
  durationMs?: number;
  label: string;
}) {
  if (durationMs == null) {
    return null;
  }
  const clock = formatRecorderClock(durationMs);
  return (
    <span className="text-xs tabular-nums text-muted-foreground" aria-label={`${label} ${clock}`}>
      {clock}
    </span>
  );
}

export function TextBubble({
  body,
  mine,
  pending,
  sendingLabel,
  className,
}: BubbleFrame & { body: string; sendingLabel?: string }) {
  return (
    <div
      data-slot="text-bubble"
      className={cn(textBubbleClass(mine, pending), className)}
    >
      <p className="m-0 whitespace-pre-wrap">{typeset(body)}</p>
      {pending && sendingLabel ? <PendingBadge label={sendingLabel} /> : null}
    </div>
  );
}

export function AudioBubble({
  src,
  durationMs,
  caption,
  mine,
  pending,
  labels,
  className,
}: BubbleFrame & {
  src: string;
  durationMs?: number;
  caption?: string;
  labels: ChatBubbleLabels;
}) {
  return (
    <div
      data-slot="audio-bubble"
      className={cn(mediaBubbleClass(mine, pending), className)}
    >
      <audio
        controls
        preload="metadata"
        src={src}
        aria-label={labels.voiceMessage}
        className="h-10 w-full"
      />
      <div className="flex items-center justify-between gap-2">
        <DurationLabel durationMs={durationMs} label={labels.duration} />
        {pending ? <PendingBadge label={labels.sending} /> : null}
      </div>
      {caption ? <p className="m-0 whitespace-pre-wrap">{typeset(caption)}</p> : null}
    </div>
  );
}

export function VideoBubble({
  src,
  poster,
  durationMs,
  caption,
  mine,
  pending,
  labels,
  player,
  className,
}: BubbleFrame & {
  src: string;
  poster?: string;
  durationMs?: number;
  caption?: string;
  labels: ChatBubbleLabels;
  /** Replaces the plain video element, e.g. with an annotated player (#197). */
  player?: ReactNode;
}) {
  return (
    <div
      data-slot="video-bubble"
      className={cn(mediaBubbleClass(mine, pending), "min-w-64", className)}
    >
      {player ?? (
        <video
          controls
          playsInline
          preload="metadata"
          src={src}
          poster={poster}
          aria-label={labels.videoMessage}
          className="aspect-video w-full rounded-lg bg-black object-contain"
        />
      )}
      <div className="flex items-center justify-between gap-2">
        <DurationLabel durationMs={durationMs} label={labels.duration} />
        {pending ? <PendingBadge label={labels.sending} /> : null}
      </div>
      {caption ? <p className="m-0 whitespace-pre-wrap">{typeset(caption)}</p> : null}
    </div>
  );
}

/** #241 lot 3: an image, opened full size in a new tab. */
export function ImageBubble({
  src,
  name,
  caption,
  mine,
  pending,
  labels,
  className,
}: BubbleFrame & {
  src: string;
  name?: string;
  caption?: string;
  labels: ChatBubbleLabels;
}) {
  return (
    <div
      data-slot="image-bubble"
      className={cn(mediaBubbleClass(mine, pending), "min-w-0 p-1.5", className)}
    >
      <a
        href={src}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={labels.openImage}
        className="block overflow-hidden rounded-md"
      >
        <img
          src={src}
          alt={name ?? labels.image}
          loading="lazy"
          className="max-h-80 w-auto max-w-full object-contain"
        />
      </a>
      {pending ? <PendingBadge label={labels.sending} /> : null}
      {caption ? <p className="m-0 whitespace-pre-wrap px-1.5 pb-1">{typeset(caption)}</p> : null}
    </div>
  );
}

/** #241 lot 3: a PDF: name, size, opened (downloaded) in a new tab. */
export function FileBubble({
  src,
  name,
  sizeBytes,
  caption,
  mine,
  pending,
  labels,
  className,
}: BubbleFrame & {
  src: string;
  name?: string;
  sizeBytes?: number;
  caption?: string;
  labels: ChatBubbleLabels;
}) {
  return (
    <div data-slot="file-bubble" className={cn(mediaBubbleClass(mine, pending), className)}>
      <a
        href={src}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${labels.openFile} ${name ?? ""}`.trim()}
        className="flex items-center gap-3 rounded-lg p-1 hover:bg-accent/50"
      >
        <FileText className="size-8 shrink-0 text-muted-foreground" aria-hidden />
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-medium">{name ?? labels.file}</span>
          <span className="text-xs text-muted-foreground">
            {labels.file}
            {sizeBytes != null ? ` · ${labels.fileSize(sizeBytes)}` : ""}
          </span>
        </span>
      </a>
      {pending ? <PendingBadge label={labels.sending} /> : null}
      {caption ? <p className="m-0 whitespace-pre-wrap">{typeset(caption)}</p> : null}
    </div>
  );
}

/** #241: what is left of a deleted message, for both participants. */
export function DeletedBubble({
  label,
  mine,
  className,
}: { label: string; mine?: boolean; className?: string }) {
  return (
    <div
      data-slot="deleted-bubble"
      className={cn(
        "rounded-lg border border-dashed border-border px-4 py-2 text-sm italic text-muted-foreground",
        mine ? "rounded-br-[0.2rem]" : "rounded-bl-[0.2rem]",
        className,
      )}
    >
      {label}
    </div>
  );
}

export function ChatMessageContent({
  message,
  mine,
  labels,
  videoPlayer,
}: {
  message: ChatRenderedMessage;
  mine?: boolean;
  labels: ChatBubbleLabels;
  /** Video messages only: replaces the plain video element. */
  videoPlayer?: ReactNode;
}) {
  if (message.deleted) {
    return <DeletedBubble label={labels.deleted} mine={mine} />;
  }

  if (message.kind === "image" || message.kind === "file") {
    if (!message.attachmentUrl) {
      return (
        <TextBubble
          body={message.body || (message.kind === "image" ? labels.image : labels.file)}
          mine={mine}
          pending={message.pending}
          sendingLabel={labels.sending}
        />
      );
    }
    return message.kind === "image" ? (
      <ImageBubble
        src={message.attachmentUrl}
        name={message.attachmentName}
        caption={message.body}
        mine={mine}
        pending={message.pending}
        labels={labels}
      />
    ) : (
      <FileBubble
        src={message.attachmentUrl}
        name={message.attachmentName}
        sizeBytes={message.sizeBytes}
        caption={message.body}
        mine={mine}
        pending={message.pending}
        labels={labels}
      />
    );
  }

  if (message.kind === "audio") {
    if (!message.attachmentUrl) {
      return (
        <TextBubble
          body={message.body || labels.voiceMessage}
          mine={mine}
          pending={message.pending}
          sendingLabel={labels.sending}
        />
      );
    }
    return (
      <AudioBubble
        src={message.attachmentUrl}
        durationMs={message.durationMs}
        caption={message.body}
        mine={mine}
        pending={message.pending}
        labels={labels}
      />
    );
  }

  if (message.kind === "video") {
    if (!message.attachmentUrl) {
      return (
        <TextBubble
          body={message.body || labels.videoMessage}
          mine={mine}
          pending={message.pending}
          sendingLabel={labels.sending}
        />
      );
    }
    return (
      <VideoBubble
        src={message.attachmentUrl}
        poster={message.posterUrl}
        durationMs={message.durationMs}
        caption={message.body}
        mine={mine}
        pending={message.pending}
        labels={labels}
        player={videoPlayer}
      />
    );
  }

  return (
    <TextBubble
      body={message.body ?? ""}
      mine={mine}
      pending={message.pending}
      sendingLabel={labels.sending}
    />
  );
}
