import * as React from "react"

import { HoneycombCell } from "@allaboard/ui/components/subject"
import { cn } from "@allaboard/ui/lib/utils"

/**
 * What a list shows before its first item: one open cell, what is missing, and
 * the action that fills it.
 */
function EmptyState({
  title,
  description,
  action,
  className,
  ...props
}: Omit<React.ComponentProps<"div">, "title"> & {
  title: React.ReactNode
  description?: React.ReactNode
  action?: React.ReactNode
}) {
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "surface-card flex gap-5 px-(--gutter) py-7",
        description || action ? "items-start" : "items-center",
        className
      )}
      {...props}
    >
      <HoneycombCell open className="max-sm:hidden" />
      <div className="min-w-0">
        <p className="text-subheading m-0 text-foreground">{title}</p>
        {description ? (
          <p className="mt-1.5 mb-0 max-w-[34rem] text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        ) : null}
        {action ? <div className="mt-4">{action}</div> : null}
      </div>
    </div>
  )
}

export { EmptyState }
