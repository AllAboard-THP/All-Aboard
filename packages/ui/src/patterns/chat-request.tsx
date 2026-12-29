"use client";

import type { ReactNode } from "react";

import { Button } from "../components/button";

/**
 * Message requests in a thread: what the recipient answers, and what the sender
 * reads while they wait. Spec: Docs/product/connections.md (slice 1).
 */

export type ChatRequestLabels = {
  accept: string;
  ignore: string;
  block: string;
  report: string;
};

export const chatRequestLabelsFr: ChatRequestLabels = {
  accept: "Accepter",
  ignore: "Ignorer",
  block: "Bloquer",
  report: "Signaler",
};

/** For the recipient, above the composer. Without `onIgnore`, it was ignored already. */
export function ChatRequestPanel({
  title,
  context,
  description,
  labels,
  onAccept,
  onIgnore,
  onBlock,
  onReport,
  pending = false,
}: {
  title: string;
  /** What the two share, e.g. an answered question. */
  context?: ReactNode;
  description: string;
  labels: ChatRequestLabels;
  onAccept: () => void;
  onIgnore?: () => void;
  onBlock?: () => void;
  onReport?: () => void;
  pending?: boolean;
}) {
  return (
    <section
      aria-label={title}
      data-testid="chat-request-panel"
      className="flex flex-col gap-3 border-t border-border bg-muted/50 px-5 py-4 text-sm max-sm:px-4"
    >
      <div className="grid gap-1">
        <h3 className="m-0 text-sm font-[600] text-foreground">{title}</h3>
        {context ? (
          <p className="m-0 text-copy" data-testid="chat-request-context">
            {context}
          </p>
        ) : null}
        <p className="m-0 text-muted-foreground">{description}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          onClick={onAccept}
          disabled={pending}
          data-testid="chat-request-accept"
        >
          {labels.accept}
        </Button>
        {onIgnore ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onIgnore}
            disabled={pending}
            data-testid="chat-request-ignore"
          >
            {labels.ignore}
          </Button>
        ) : null}
        {onReport ? (
          <Button
            type="button"
            size="sm"
            variant="quiet"
            onClick={onReport}
            disabled={pending}
            data-testid="chat-request-report"
          >
            {labels.report}
          </Button>
        ) : null}
        {onBlock ? (
          <Button
            type="button"
            size="sm"
            variant="quiet"
            onClick={onBlock}
            disabled={pending}
            data-testid="chat-request-block"
          >
            {labels.block}
          </Button>
        ) : null}
      </div>
    </section>
  );
}

/** For the sender: the rule before the first message, or the wait after it. */
export function ChatRequestNote({
  children,
  testId = "chat-request-note",
}: {
  children: ReactNode;
  testId?: string;
}) {
  return (
    <p
      role="status"
      data-testid={testId}
      className="m-0 border-t border-border bg-muted/50 px-5 py-3 text-sm text-muted-foreground max-sm:px-4"
    >
      {children}
    </p>
  );
}
