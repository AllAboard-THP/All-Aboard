import * as React from "react"

import { cn } from "@allaboard/ui/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "field flex field-sizing-content min-h-20 w-full px-3 py-2.5 text-base leading-relaxed md:text-[0.95rem]",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
