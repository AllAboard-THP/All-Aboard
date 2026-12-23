"use client";

import { cn } from "../lib/utils";

type LegalCguButtonProps = {
  label: string;
  /** Full name when the label is only part of a sentence. */
  ariaLabel?: string;
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  className?: string;
};

/** Text link to the terms, aligned with the other inline links. */
export function LegalCguButton({
  label,
  ariaLabel,
  onClick,
  className,
}: LegalCguButtonProps) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      onClick={onClick}
      className={cn(
        "link cursor-pointer text-sm",
        className,
      )}
    >
      {label}
    </button>
  );
}
