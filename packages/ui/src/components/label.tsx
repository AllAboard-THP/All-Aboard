"use client"

import * as React from "react"
import { Label as LabelPrimitive } from "radix-ui"

import { cn } from "@allaboard/ui/lib/utils"

/** "Tags (optionnel)": the hint in brackets reads as a detail, not as the label. */
function withQuietHint(children: React.ReactNode) {
  const [, text, hint] = typeof children === "string" ? (/^(.+?)\s*(\([^)]+\))$/.exec(children) ?? []) : []
  return text ? (
    <span>
      {text} <span className="font-normal text-muted-foreground">{hint}</span>
    </span>
  ) : (
    children
  )
}

function Label({
  className,
  children,
  ...props
}: React.ComponentProps<typeof LabelPrimitive.Root>) {
  return (
    <LabelPrimitive.Root
      data-slot="label"
      className={cn(
        "flex items-center gap-2 text-sm leading-none font-[600] text-foreground select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        className
      )}
      {...props}
    >
      {withQuietHint(children)}
    </LabelPrimitive.Root>
  )
}

export { Label }
