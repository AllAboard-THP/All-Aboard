"use client";

import { EllipsisVertical } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { Button } from "../components/button";
import { Checkbox } from "../components/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../components/dropdown-menu";
import { Textarea } from "../components/textarea";
import { cn } from "../lib/utils";

/**
 * #241 — chat safety controls: per-message menu (delete, report), the
 * conversation menu (report, block), the report and delete dialogs, and the
 * notice shown instead of the composer while a block holds.
 * View models only: no API types (packages/ui must not import @allaboard/types).
 */

export type ChatReportReasonView = "spam" | "harassment" | "inappropriate" | "other";

export const CHAT_REPORT_REASONS: ChatReportReasonView[] = [
  "spam",
  "harassment",
  "inappropriate",
  "other",
];

export const CHAT_REPORT_DETAILS_MAX = 1000;

export type ChatSafetyLabels = {
  messageActions: string;
  conversationActions: string;
  deleteMessage: string;
  reportMessage: string;
  reportPerson: string;
  block: string;
  unblock: string;
  deleteTitle: string;
  deleteDescription: string;
  deleteConfirm: string;
  cancel: string;
  reportMessageTitle: string;
  reportPersonTitle: string;
  reportDescription: string;
  /** For a person, when no message goes with the report. */
  reportPersonDescription: string;
  reasonLegend: string;
  reasons: Record<ChatReportReasonView, string>;
  detailsLabel: string;
  detailsPlaceholder: string;
  alsoBlock: string;
  reportSubmit: string;
  reportSent: string;
  blockedByMe: string;
  blockedByOther: string;
};

export const chatSafetyLabelsFr: ChatSafetyLabels = {
  messageActions: "Actions sur le message",
  conversationActions: "Actions sur la conversation",
  deleteMessage: "Supprimer",
  reportMessage: "Signaler",
  reportPerson: "Signaler cette personne",
  block: "Bloquer",
  unblock: "Débloquer",
  deleteTitle: "Supprimer ce message ?",
  deleteDescription:
    "Il sera remplacé par « Message supprimé » pour vous deux. Son fichier et ses annotations seront supprimés.",
  deleteConfirm: "Supprimer",
  cancel: "Annuler",
  reportMessageTitle: "Signaler ce message",
  reportPersonTitle: "Signaler cette personne",
  reportDescription: "L’équipe d’All-Aboard verra le message signalé et votre motif.",
  reportPersonDescription:
    "L’équipe d’All-Aboard verra votre motif et vos précisions, pas votre conversation.",
  reasonLegend: "Motif",
  reasons: {
    spam: "Spam ou publicité",
    harassment: "Harcèlement ou insultes",
    inappropriate: "Contenu inapproprié",
    other: "Autre",
  },
  detailsLabel: "Précisions (facultatif)",
  detailsPlaceholder: "Ce qui s’est passé",
  alsoBlock: "Bloquer aussi cette personne",
  reportSubmit: "Envoyer le signalement",
  reportSent: "Signalement envoyé. Merci.",
  blockedByMe: "Vous avez bloqué cette personne : aucun de vous deux ne peut écrire ici.",
  blockedByOther: "Vous ne pouvez pas répondre à cette conversation.",
};

function MenuTrigger({
  label,
  testId,
  prominent = false,
}: {
  label: string;
  testId: string;
  prominent?: boolean;
}) {
  return (
    <DropdownMenuTrigger asChild>
      <Button
        type="button"
        variant={prominent ? "outline" : "ghost"}
        size="icon"
        className={prominent ? "max-sm:grow-0!" : "size-7 text-muted-foreground"}
        aria-label={label}
        data-testid={testId}
      >
        <EllipsisVertical className="size-4" aria-hidden />
      </Button>
    </DropdownMenuTrigger>
  );
}

/** Lot 2 entries of the message menu (#241): react, reply, edit. */
export type ChatMessageMenuExtras = {
  reactLabel: string;
  replyLabel: string;
  editLabel: string;
  /** Picker order. */
  reactions: readonly string[];
  /** Emoji the viewer already used on this message. */
  myReactions?: readonly string[];
  onReact?: (emoji: string, on: boolean) => void;
  onReply?: () => void;
  /** Own text messages only. */
  onEdit?: () => void;
};

/**
 * Menu next to a message: reactions, Reply, Edit (own text), then Delete on
 * your own or Report on the other person's.
 */
export function ChatMessageMenu({
  mine,
  labels,
  onDelete,
  onReport,
  extras,
  className,
}: {
  mine: boolean;
  labels: ChatSafetyLabels;
  onDelete?: () => void;
  onReport?: () => void;
  extras?: ChatMessageMenuExtras;
  className?: string;
}) {
  const action = mine ? onDelete : onReport;
  if (!action && !extras) return null;
  const used = new Set(extras?.myReactions ?? []);
  return (
    <div className={cn("shrink-0", className)} data-slot="chat-message-menu">
      <DropdownMenu>
        <MenuTrigger label={labels.messageActions} testId="chat-message-menu" />
        <DropdownMenuContent align={mine ? "end" : "start"}>
          {extras?.onReact ? (
            <div
              role="group"
              aria-label={extras.reactLabel}
              className="flex gap-0.5 px-1 pb-1"
            >
              {extras.reactions.map((emoji) => (
                <DropdownMenuItem
                  key={emoji}
                  aria-pressed={used.has(emoji)}
                  onSelect={() => extras.onReact?.(emoji, !used.has(emoji))}
                  data-testid="chat-message-react"
                  data-emoji={emoji}
                  className={cn(
                    "justify-center px-1.5 text-base",
                    used.has(emoji) && "bg-primary/15",
                  )}
                >
                  {emoji}
                </DropdownMenuItem>
              ))}
            </div>
          ) : null}
          {extras?.onReply ? (
            <DropdownMenuItem onSelect={extras.onReply} data-testid="chat-message-reply">
              {extras.replyLabel}
            </DropdownMenuItem>
          ) : null}
          {mine && extras?.onEdit ? (
            <DropdownMenuItem onSelect={extras.onEdit} data-testid="chat-message-edit">
              {extras.editLabel}
            </DropdownMenuItem>
          ) : null}
          {mine && onDelete ? (
            <DropdownMenuItem
              variant="destructive"
              onSelect={onDelete}
              data-testid="chat-message-delete"
            >
              {labels.deleteMessage}
            </DropdownMenuItem>
          ) : null}
          {!mine && onReport ? (
            <DropdownMenuItem onSelect={onReport} data-testid="chat-message-report">
              {labels.reportMessage}
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** Conversation header or profile menu: report the other person, block or unblock. */
export function ChatConversationMenu({
  labels,
  blockedByMe,
  onReport,
  onBlock,
  onUnblock,
  prominent = false,
  children,
}: {
  labels: ChatSafetyLabels;
  blockedByMe: boolean;
  /** Left out when there is nothing to report. */
  onReport?: () => void;
  onBlock: () => void;
  onUnblock: () => void;
  /** Beside full-size buttons, on a profile. */
  prominent?: boolean;
  /** More `DropdownMenuItem`s, before Report and Block. */
  children?: ReactNode;
}) {
  return (
    <DropdownMenu>
      <MenuTrigger
        label={labels.conversationActions}
        testId="chat-conversation-menu"
        prominent={prominent}
      />
      <DropdownMenuContent align="end">
        {children}
        {onReport ? (
          <DropdownMenuItem onSelect={onReport} data-testid="chat-report-person">
            {labels.reportPerson}
          </DropdownMenuItem>
        ) : null}
        {blockedByMe ? (
          <DropdownMenuItem onSelect={onUnblock} data-testid="chat-unblock">
            {labels.unblock}
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem
            variant="destructive"
            onSelect={onBlock}
            data-testid="chat-block"
          >
            {labels.block}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ChatDeleteDialog({
  open,
  onOpenChange,
  onConfirm,
  labels,
  pending,
  error,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  labels: ChatSafetyLabels;
  pending?: boolean;
  error?: string | null;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="chat-delete-dialog">
        <DialogHeader>
          <DialogTitle>{labels.deleteTitle}</DialogTitle>
          <DialogDescription>{labels.deleteDescription}</DialogDescription>
        </DialogHeader>
        {error ? (
          <p role="alert" className="m-0 text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {labels.cancel}
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={onConfirm}
            disabled={pending}
            data-testid="chat-delete-confirm"
          >
            {labels.deleteConfirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export type ChatReportSubmission = {
  reason: ChatReportReasonView;
  details?: string;
  block: boolean;
};

/** Report a message (`target: "message"`) or the other person. */
export function ChatReportDialog({
  open,
  onOpenChange,
  target,
  onSubmit,
  labels,
  pending,
  error,
  alreadyBlocked,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: "message" | "person";
  onSubmit: (report: ChatReportSubmission) => void;
  labels: ChatSafetyLabels;
  pending?: boolean;
  error?: string | null;
  /** Hides the "also block" box when the viewer already blocked the person. */
  alreadyBlocked?: boolean;
}) {
  const id = useId();
  const [reason, setReason] = useState<ChatReportReasonView | null>(null);
  const [details, setDetails] = useState("");
  const [block, setBlock] = useState(false);

  function reset(next: boolean) {
    if (!next) {
      setReason(null);
      setDetails("");
      setBlock(false);
    }
    onOpenChange(next);
  }

  return (
    <Dialog open={open} onOpenChange={reset}>
      <DialogContent data-testid="chat-report-dialog">
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!reason) return;
            const trimmed = details.trim();
            onSubmit({ reason, block, ...(trimmed ? { details: trimmed } : {}) });
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {target === "message" ? labels.reportMessageTitle : labels.reportPersonTitle}
            </DialogTitle>
            <DialogDescription>
              {target === "message" ? labels.reportDescription : labels.reportPersonDescription}
            </DialogDescription>
          </DialogHeader>

          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-1 text-sm font-medium">{labels.reasonLegend}</legend>
            {CHAT_REPORT_REASONS.map((value) => (
              <label key={value} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name={`${id}-reason`}
                  value={value}
                  checked={reason === value}
                  onChange={() => setReason(value)}
                  className="size-4 accent-primary"
                  data-testid={`chat-report-reason-${value}`}
                />
                {labels.reasons[value]}
              </label>
            ))}
          </fieldset>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-details`} className="text-sm font-medium">
              {labels.detailsLabel}
            </label>
            <Textarea
              id={`${id}-details`}
              value={details}
              maxLength={CHAT_REPORT_DETAILS_MAX}
              placeholder={labels.detailsPlaceholder}
              onChange={(event) => setDetails(event.target.value)}
              data-testid="chat-report-details"
            />
          </div>

          {alreadyBlocked ? null : (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={block}
                onCheckedChange={(checked) => setBlock(checked === true)}
                data-testid="chat-report-block"
              />
              {labels.alsoBlock}
            </label>
          )}

          {error ? (
            <p role="alert" className="m-0 text-sm text-destructive">
              {error}
            </p>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => reset(false)}>
              {labels.cancel}
            </Button>
            <Button
              type="submit"
              disabled={!reason || pending}
              data-testid="chat-report-submit"
            >
              {labels.reportSubmit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Replaces the composer while a block holds. */
export function ChatBlockedNotice({
  blockedByMe,
  labels,
  onUnblock,
  pending,
}: {
  blockedByMe: boolean;
  labels: ChatSafetyLabels;
  onUnblock?: () => void;
  pending?: boolean;
}) {
  return (
    <div
      role="status"
      data-testid="chat-blocked-notice"
      className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/50 px-4 py-3 text-sm text-muted-foreground"
    >
      <p className="m-0">{blockedByMe ? labels.blockedByMe : labels.blockedByOther}</p>
      {blockedByMe && onUnblock ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onUnblock}
          disabled={pending}
          data-testid="chat-blocked-unblock"
        >
          {labels.unblock}
        </Button>
      ) : null}
    </div>
  );
}
