import * as React from "react"

import { cn } from "@allaboard/ui/lib/utils"

/** Native checkbox or radio in the palette. Behaviour and events stay native. */
function NativeCheck({
  type = "checkbox",
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "type"> & { type?: "checkbox" | "radio" }) {
  return <input type={type} data-slot="native-check" className={cn("field-check", className)} {...props} />
}

export { NativeCheck }
