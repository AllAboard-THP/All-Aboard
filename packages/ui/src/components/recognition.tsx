import * as React from "react"

import { cn } from "@allaboard/ui/lib/utils"

/**
 * Lit panel of the landing's "Ce que tu transmets compte aussi": what was
 * recognised on the left, the figure (`PlusOnes figure`) on the right. It is a
 * plate of its own: a list of what it counts goes in a panel under it. In a
 * narrow column the figure goes above, still on the right.
 */
function Recognition({
  figure,
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & { figure?: React.ReactNode }) {
  return (
    <div
      data-slot="recognition"
      className={cn("surface-card recognition-field @container px-[calc(var(--gutter)+0.3rem)] py-8", className)}
      {...props}
    >
      <div className="flex items-center justify-between gap-x-8 gap-y-3 max-sm:gap-x-5 @max-[19rem]:flex-col-reverse @max-[19rem]:items-stretch">
        <div className="min-w-0 flex-1">{children}</div>
        {figure ? <div className="shrink-0 @max-[19rem]:self-end">{figure}</div> : null}
      </div>
    </div>
  )
}

export { Recognition }
