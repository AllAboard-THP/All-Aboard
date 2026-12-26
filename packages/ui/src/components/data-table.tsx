import * as React from "react"

import { cn } from "@allaboard/ui/lib/utils"

/**
 * Table for a Panel: plain cells, hairlines that stop at the gutter, and a
 * sideways scroll when the screen is too narrow.
 */
function DataTable({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <div className="overflow-x-auto px-(--gutter)">
      <table
        data-slot="data-table"
        className={cn(
          "w-full min-w-[40rem] border-collapse text-left text-sm text-muted-foreground",
          "[&_td]:px-4 [&_td]:py-3 [&_th]:px-4 [&_th]:py-3 [&_th]:font-[600] [&_tr>*:first-child]:pl-0 [&_tr>*:last-child]:pr-0",
          "[&_tbody_tr]:border-t [&_tbody_tr]:border-border [&_tbody_td:first-child]:font-[600] [&_tbody_td:first-child]:text-foreground",
          className
        )}
        {...props}
      />
    </div>
  )
}

export { DataTable }
