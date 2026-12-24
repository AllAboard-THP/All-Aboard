import type { ReactNode } from "react";

import { typeset } from "../lib/typeset";
import { cn } from "../lib/utils";

/** "On avance mieux à plusieurs.": the words that matter take the mint ink. */
function withAccent(text: string, words?: string): ReactNode {
  const title = typeset(text);
  const accent = words ? typeset(words) : "";
  const at = accent ? title.lastIndexOf(accent) : -1;
  return at < 0 ? (
    title
  ) : (
    <>
      {title.slice(0, at)}
      <span className="arrival-text">{accent}</span>
      {title.slice(at + accent.length)}
    </>
  );
}

/** Last line of the panel, under a rule: the way to the other entry page. */
export function AuthSwitch({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 border-t border-border pt-4 text-sm text-muted-foreground">{children}</p>
  );
}

/**
 * Sign-in, sign-up, onboarding: the opening of the landing with a form in it.
 * Same left edge, copy on the left, ribbon on the right.
 */
export function AuthLayout({
  title,
  accent,
  description,
  footer,
  className,
  children,
}: {
  title: string;
  /** Words of the title set in mint. */
  accent?: string;
  description?: ReactNode;
  /** Under the panel: a way back. */
  footer?: ReactNode;
  className?: string;
  /** The form panel. */
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "animate-fade-in relative z-10 mx-auto flex min-h-[calc(100svh-4.75rem)] w-[min(100%-2.5rem,82rem)] flex-1 flex-col pt-[clamp(2.25rem,11vh,8rem)] pb-12 sm:w-[min(100%-6rem,82rem)]",
        className,
      )}
    >
      <div className="stage-veil w-fit self-start md:before:hidden">
        <h1 className="text-display honey-title m-0 max-w-[40rem] text-balance text-foreground max-md:max-w-[19rem]">
          {withAccent(title, accent)}
        </h1>
        {description ? (
          <p className="text-lead mt-4 mb-0 max-w-[29rem] text-balance text-copy max-md:max-w-[19rem] sm:whitespace-pre-line">
            {description}
          </p>
        ) : null}
      </div>
      {/* Fields as tall as the button that closes the form, the same space all around. */}
      <div className="mt-8 w-full max-w-[29rem] [&_[data-slot=card]]:py-(--gutter) [&_input.field]:h-12">
        {children}
      </div>
      {footer ? (
        <div className="back-link stage-veil mt-5 self-start text-sm before:-inset-x-7 before:-inset-y-4 md:before:hidden">
          {footer}
        </div>
      ) : null}
    </div>
  );
}
