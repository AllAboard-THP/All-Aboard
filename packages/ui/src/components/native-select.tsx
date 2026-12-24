import * as React from "react"

import { cn } from "@allaboard/ui/lib/utils"

/** Native `<select>` in the look of the other fields. */
function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="native-select"
      className={cn("field h-10 w-full min-w-0 cursor-pointer px-3 text-base md:text-[0.95rem]", className)}
      {...props}
    />
  )
}

export { NativeSelect }
