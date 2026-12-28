"use client"

import * as React from "react"

import { cn } from "@allaboard/ui/lib/utils"

const SELECTED = '[aria-pressed="true"], [aria-selected="true"], [aria-current]'

/**
 * `choice` buttons side by side. They wrap when there is room and slide on a
 * phone, so a long list of filters never pushes the content off the screen.
 * The selected choice is brought into view: the last one, when a sort and its
 * filters share the row, because the sort always has a value.
 */
function ChoiceRow({
  as: Comp = "div",
  className,
  ...props
}: React.ComponentProps<"div"> & { as?: "div" | "nav" }) {
  const row = React.useRef<HTMLDivElement>(null)
  const shown = React.useRef<Element | null>(null)

  React.useEffect(() => {
    const element = row.current
    const selected = [...(element?.querySelectorAll<HTMLElement>(SELECTED) ?? [])].at(-1) ?? null
    if (element && selected && selected !== shown.current) {
      element.scrollLeft = selected.offsetLeft - (element.clientWidth - selected.offsetWidth) / 2
    }
    shown.current = selected
  })

  return <Comp ref={row} data-slot="choice-row" className={cn("choice-row", className)} {...props} />
}

export { ChoiceRow }
