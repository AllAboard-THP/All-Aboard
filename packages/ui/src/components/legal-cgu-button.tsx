"use client";

import { cn } from "../lib/utils";

type LegalCguButtonProps = {
  label: string;
  /** Full name when the label is only part of a sentence. */
  ariaLabel?: string;
  onClick?: () => void;
  className?: string;
};

/**
 * Text link to the terms, inside a sentence. A native button is a block that
 * drops to the next line as a whole: this one wraps with the words around it.
 */
export function LegalCguButton({
  label,
  ariaLabel,
  onClick,
  className,
}: LegalCguButtonProps) {
  return (
    <span
      role="button"
      tabIndex={0}
      aria-label={ariaLabel}
      onClick={(event) => {
        // In the label of a checkbox, reading the terms does not accept them.
        event.preventDefault();
        event.stopPropagation();
        onClick?.();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onClick?.();
      }}
      className={cn("link cursor-pointer text-sm", className)}
    >
      {label}
    </span>
  );
}
