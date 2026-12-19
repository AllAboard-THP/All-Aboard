"use client";

import { CornerUpLeft, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "../components/button";
import { cn } from "../lib/utils";

/**
 * #241 lot 2 — reactions, reply quotes, inline edit, "Seen" and "typing".
 * View models only: no API types (packages/ui must not import @allaboard/types).
 */

/** Picker order. `❤️` is U+2764 U+FE0F. */
export const CHAT_REACTION_CHOICES = ["👍", "❤️", "😂", "😮", "🙏", "✅"] as const;
export type ChatReactionChoice = (typeof CHAT_REACTION_CHOICES)[number];

export type ChatReactionView = {
  emoji: ChatReactionChoice;
  count: number;
  mine: boolean;
};

export type ChatReplyView = {
  authorName: string;
  /** Text or caption excerpt; absent for a media without caption or a deleted message. */
  excerpt?: string;
  kind: "text" | "audio" | "video" | "image" | "file";
  deleted: boolean;
};

export type ChatMessageExtrasLabels = {
  react: string;
  reactionCount: (emoji: string, count: number) => string;
  reply: string;
  replyingTo: (name: string) => string;
  cancelReply: string;
  edit: string;
  edited: string;
  editSave: string;
  editCancel: string;
  editLabel: string;
  seen: string;
  typing: (name: string) => string;
  quoteVoice: string;
  quoteVideo: string;
  quoteImage: string;
  quoteFile: string;
  quoteDeleted: string;
};

export const chatMessageExtrasLabelsFr: ChatMessageExtrasLabels = {
  react: "Réagir",
  reactionCount: (emoji, count) => `${emoji} ${count}`,
  reply: "Répondre",
  replyingTo: (name) => `Réponse à ${name}`,
  cancelReply: "Annuler la réponse",
  edit: "Modifier",
  edited: "modifié",
  editSave: "Enregistrer",
  editCancel: "Annuler",
  editLabel: "Modifier le message",
  seen: "Vu",
  typing: (name) => `${name} écrit…`,
  quoteVoice: "Message vocal",
  quoteVideo: "Message vidéo",
  quoteImage: "Image",
  quoteFile: "PDF",
  quoteDeleted: "Message supprimé",
};

function quoteText(reply: ChatReplyView, labels: ChatMessageExtrasLabels): string {
  if (reply.deleted) return labels.quoteDeleted;
  if (reply.excerpt) return reply.excerpt;
  if (reply.kind === "audio") return labels.quoteVoice;
  if (reply.kind === "image") return labels.quoteImage;
  if (reply.kind === "file") return labels.quoteFile;
  return labels.quoteVideo;
}

/** Reaction chips under a message. A chip toggles the viewer's own reaction. */
export function ChatReactionBar({
  reactions,
  onToggle,
  labels,
  mine,
  disabled,
}: {
  reactions: ChatReactionView[];
  onToggle?: (emoji: ChatReactionChoice, on: boolean) => void;
  labels: ChatMessageExtrasLabels;
  /** The message is the viewer's: align chips on the right. */
  mine?: boolean;
  disabled?: boolean;
}) {
  if (reactions.length === 0) return null;
  return (
    <div
      className={cn("flex flex-wrap gap-1", mine ? "justify-end" : "justify-start")}
      data-slot="chat-reaction-bar"
    >
      {reactions.map((reaction) => (
        <button
          key={reaction.emoji}
          type="button"
          aria-pressed={reaction.mine}
          aria-label={labels.reactionCount(reaction.emoji, reaction.count)}
          disabled={disabled || !onToggle}
          onClick={() => onToggle?.(reaction.emoji, !reaction.mine)}
          data-testid="chat-reaction"
          className={cn(
            "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs tabular-nums transition-colors",
            reaction.mine
              ? "border-primary/60 bg-primary/15 text-foreground"
              : "border-border bg-muted text-muted-foreground hover:bg-accent",
            "disabled:cursor-default disabled:hover:bg-muted",
          )}
        >
          <span aria-hidden>{reaction.emoji}</span>
          <span aria-hidden>{reaction.count}</span>
        </button>
      ))}
    </div>
  );
}

/** The quoted message above a reply. Clicking it jumps to the original. */
export function ChatReplyQuote({
  reply,
  labels,
  mine,
  onJump,
}: {
  reply: ChatReplyView;
  labels: ChatMessageExtrasLabels;
  mine?: boolean;
  onJump?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onJump}
      disabled={!onJump || reply.deleted}
      data-testid="chat-reply-quote"
      className={cn(
        "flex max-w-full flex-col items-start rounded-lg border-l-2 border-primary/60 bg-muted/60 px-2.5 py-1 text-left text-xs",
        mine ? "self-end" : "self-start",
        "enabled:hover:bg-muted",
      )}
    >
      <span className="font-medium text-foreground">{reply.authorName}</span>
      <span
        className={cn(
          "line-clamp-2 text-muted-foreground",
          reply.deleted && "italic",
        )}
      >
        {quoteText(reply, labels)}
      </span>
    </button>
  );
}

/** Shown above the composer while replying. */
export function ChatReplyBanner({
  reply,
  labels,
  onCancel,
}: {
  reply: ChatReplyView;
  labels: ChatMessageExtrasLabels;
  onCancel: () => void;
}) {
  return (
    <div
      className="flex items-start gap-2 border-t border-border bg-muted/40 px-4 py-2 text-xs"
      data-testid="chat-reply-banner"
    >
      <CornerUpLeft className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="m-0 font-medium text-foreground">{labels.replyingTo(reply.authorName)}</p>
        <p className="m-0 truncate text-muted-foreground">{quoteText(reply, labels)}</p>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-6"
        aria-label={labels.cancelReply}
        onClick={onCancel}
        data-testid="chat-reply-cancel"
      >
        <X className="size-3.5" aria-hidden />
      </Button>
    </div>
  );
}

/** Inline editor that replaces a text bubble. Enter saves, Escape cancels. */
export function ChatMessageEditor({
  initialBody,
  labels,
  onSave,
  onCancel,
  pending,
  error,
}: {
  initialBody: string;
  labels: ChatMessageExtrasLabels;
  onSave: (body: string) => void;
  onCancel: () => void;
  pending?: boolean;
  error?: string | null;
}) {
  const [value, setValue] = useState(initialBody);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.focus();
    element.setSelectionRange(element.value.length, element.value.length);
  }, []);
  const trimmed = value.trim();
  const unchanged = trimmed === initialBody.trim();

  return (
    <form
      className="flex w-full min-w-64 flex-col gap-2"
      data-testid="chat-message-editor"
      onSubmit={(event) => {
        event.preventDefault();
        if (!trimmed || unchanged || pending) return;
        onSave(trimmed);
      }}
    >
      <textarea
        ref={ref}
        value={value}
        aria-label={labels.editLabel}
        maxLength={10_000}
        rows={Math.min(6, Math.max(2, value.split("\n").length))}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          } else if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
        data-testid="chat-message-editor-input"
        className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      {error ? (
        <p role="alert" className="m-0 text-xs text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="outline" onClick={onCancel}>
          {labels.editCancel}
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={!trimmed || unchanged || pending}
          data-testid="chat-message-editor-save"
        >
          {labels.editSave}
        </Button>
      </div>
    </form>
  );
}

/** "Name is typing…" line, with three animated dots. */
export function ChatTypingIndicator({
  name,
  labels,
}: {
  name: string;
  labels: ChatMessageExtrasLabels;
}) {
  return (
    <p
      role="status"
      aria-live="polite"
      className="m-0 flex items-center gap-2 px-4 pb-1 text-xs text-muted-foreground"
      data-testid="chat-typing"
    >
      <span className="inline-flex gap-0.5" aria-hidden>
        {[0, 150, 300].map((delay) => (
          <span
            key={delay}
            className="size-1 animate-bounce rounded-full bg-muted-foreground motion-reduce:animate-none"
            style={{ animationDelay: `${delay}ms` }}
          />
        ))}
      </span>
      {labels.typing(name)}
    </p>
  );
}
