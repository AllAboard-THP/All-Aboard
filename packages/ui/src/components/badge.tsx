import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "@allaboard/ui/lib/utils"

/**
 * State of a thing, written in its colour like "Résolue" on the landing: no box.
 * `honey` is recognition only. `secondary` keeps a box, for a value that is not
 * a state. `count` is the solid pill of what the reader has not seen.
 */
const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center gap-1 text-[0.81rem] leading-[1.45] font-normal whitespace-nowrap [&>svg]:pointer-events-none [&>svg]:size-3",
  {
    variants: {
      variant: {
        default: "text-primary",
        secondary: "rounded-sm border border-border bg-secondary px-2 text-copy",
        destructive: "text-destructive",
        outline: "text-muted-foreground",
        honey: "font-[600] text-honey tabular-nums",
        info: "text-ice",
        count:
          "min-w-5 justify-center rounded-full bg-primary px-1.5 text-[0.72rem] leading-5 font-[620] text-primary-foreground tabular-nums",
        ghost: "text-copy",
        link: "text-primary underline-offset-4 [a&]:hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
