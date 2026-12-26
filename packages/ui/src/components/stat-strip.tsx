import * as React from "react"

import { cn } from "@allaboard/ui/lib/utils"

/** Counters of a page on one line of text, under its header. No box, no big figure. */
function StatStrip({ className, ...props }: React.ComponentProps<"dl">) {
  return (
    <dl
      data-slot="stat-strip"
      className={cn("m-0 flex flex-wrap items-baseline gap-x-7 gap-y-2 text-[0.95rem]", className)}
      {...props}
    />
  )
}

/** One counter. `active` turns its figure mint when it calls for an action. */
function Stat({
  value,
  label,
  active = false,
  className,
  ...props
}: Omit<React.ComponentProps<"div">, "children"> & {
  value: React.ReactNode
  label: React.ReactNode
  active?: boolean
}) {
  return (
    <div
      data-slot="stat"
      data-active={active || undefined}
      className={cn("flex flex-row-reverse items-baseline justify-end gap-1.5", className)}
      {...props}
    >
      <dt className={active ? "text-copy" : "text-muted-foreground"}>{label}</dt>
      <dd
        className={cn(
          "m-0 text-[1.15rem] font-[620] tracking-[-0.03em] tabular-nums",
          active ? "text-primary" : "text-foreground"
        )}
      >
        {value}
      </dd>
    </div>
  )
}

export { Stat, StatStrip }
