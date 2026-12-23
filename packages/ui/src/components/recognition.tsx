import * as React from "react"

import { cn } from "@allaboard/ui/lib/utils"

/**
 * Lit panel of the landing's "Ce que tu transmets compte aussi": what was
 * recognised on the left, the figure (`PlusOnes figure`) on the right. It is a
 * plate of its own: a list of what it counts goes in a panel under it.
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
      className={cn(
        "surface-card recognition-field flex items-center justify-between gap-x-8 gap-y-4 px-(--gutter) py-8 max-sm:gap-x-5",
        className
      )}
      {...props}
    >
      <div className="min-w-0 flex-1">{children}</div>
      {figure}
    </div>
  )
}

export { Recognition }
