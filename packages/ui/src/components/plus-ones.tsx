import * as React from "react"

import { cn } from "@allaboard/ui/lib/utils"

/**
 * Number of +1 received, in honey: "+3". Takes the translated text, so
 * "Aucun +1" is possible too and stays quiet.
 */
function PlusOnes({
  text,
  figure = false,
  className,
  ...props
}: Omit<React.ComponentProps<"p">, "children"> & {
  text: string
  /** The large one of a `Recognition` panel. */
  figure?: boolean
}) {
  const received = /^\+\d/.test(text)
  return (
    <p
      data-slot="plus-ones"
      className={cn(
        "m-0 shrink-0",
        received ? "plus-mark" : "text-muted-foreground",
        received && figure && "text-[clamp(3.2rem,5.4vw,4.4rem)]",
        className
      )}
      {...props}
    >
      {text}
    </p>
  )
}

export { PlusOnes }
