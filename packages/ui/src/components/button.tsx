import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "@allaboard/ui/lib/utils"

/**
 * Solid mint is for the main action of a screen, once. `choice` is the on/off chip of the
 * landing discussion: its selected look follows `aria-pressed`, `aria-current`
 * or `aria-selected`, so the state is written once, for everyone. Text actions
 * and links have their own variants, so no screen invents one.
 */
const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md border border-transparent text-[0.92rem] leading-none font-[620] whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] duration-300 disabled:pointer-events-none disabled:text-muted-foreground disabled:opacity-80 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          // Not ready yet: the same button, unlit.
          "bg-primary text-primary-foreground hover:bg-arrival-hover motion-safe:hover:-translate-y-px disabled:bg-accent disabled:text-arrival-soft disabled:opacity-100",
        destructive:
          "border-coral-line bg-coral-fill text-destructive hover:border-destructive",
        // The main action of one row, when a list holds many of them. The mint
        // tint is left to what is selected.
        soft: "border-arrival-line bg-transparent text-primary hover:border-primary hover:bg-accent",
        outline:
          "border-input bg-transparent text-foreground hover:border-arrival-soft hover:bg-accent hover:text-accent-foreground",
        // Slate of the language switch of the landing: next to a field or a menu.
        secondary:
          "border-border bg-secondary text-secondary-foreground hover:border-arrival-line hover:text-accent-foreground",
        ghost:
          "text-copy hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline decoration-arrival-line underline-offset-4 hover:decoration-current disabled:no-underline",
        // An action that steps back behind the others: withdraw, cancel, delete.
        quiet:
          "font-normal text-muted-foreground underline decoration-border underline-offset-4 hover:text-primary hover:decoration-current disabled:no-underline",
        // Same step back, for what cannot be undone.
        quietDanger:
          "font-normal text-destructive underline decoration-coral-line underline-offset-4 hover:decoration-current disabled:no-underline",
        choice:
          "font-medium text-copy hover:border-arrival-line hover:bg-accent hover:text-accent-foreground aria-pressed:border-arrival-line aria-pressed:bg-accent aria-pressed:text-accent-foreground aria-selected:border-arrival-line aria-selected:bg-accent aria-selected:text-accent-foreground aria-[current]:border-arrival-line aria-[current]:bg-accent aria-[current]:text-accent-foreground",
        // Second row of filters: words only, the chosen one in mint.
        choiceText:
          "font-normal text-muted-foreground underline decoration-transparent underline-offset-[0.4em] hover:text-primary aria-pressed:text-primary aria-pressed:decoration-arrival-line aria-selected:text-primary aria-selected:decoration-arrival-line aria-[current]:text-primary aria-[current]:decoration-arrival-line",
        landingHeaderGhost:
          "font-medium text-foreground/90 hover:bg-white/10 hover:text-white",
        landingHeaderOutline:
          "border-white/25 bg-transparent font-medium text-white hover:bg-white/10 hover:text-white",
      },
      size: {
        default: "h-10 px-4 has-[>svg]:px-3.5",
        xs: "h-7 gap-1 rounded-sm px-2.5 text-xs has-[>svg]:px-2 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-9 gap-1.5 px-3.5 text-sm has-[>svg]:px-3",
        lg: "h-11 px-5 has-[>svg]:px-4",
        // The one action of a sign-in or sign-up screen, lit as on the landing.
        cta: "h-12 px-6 text-base enabled:shadow-[0_0_30px_rgb(128_255_216/0.17)] enabled:hover:shadow-[0_0_40px_rgb(128_255_218/0.3)]",
        icon: "size-10",
        "icon-xs": "size-6 rounded-sm [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8",
        "icon-lg": "size-11",
      },
    },
    // Text has the size of its words, whatever the `size`.
    compoundVariants: [
      { variant: "link", className: "h-auto border-0 px-0" },
      { variant: "choiceText", className: "h-auto border-0 px-0 py-1.5" },
      { variant: ["quiet", "quietDanger"], className: "h-auto border-0 px-0 py-1.5 not-first:ml-2" },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  )
}

export { Button, buttonVariants }
