import { cn } from "@allaboard/ui/lib/utils"

/**
 * The two sails of the logo as a mint outline, as the ribbon draws them above
 * the sign-up of the landing. Decorative: it never replaces the logo.
 */
export function SailMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="8.5 11.5 28 34"
      fill="none"
      stroke="var(--arrival)"
      strokeWidth="0.9"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden
      data-slot="sail-mark"
      className={cn("sail-mark block", className)}
    >
      <path pathLength={1} d="M10 44H22V13Z" />
      <path pathLength={1} d="M25 13V44H35Z" />
    </svg>
  )
}
