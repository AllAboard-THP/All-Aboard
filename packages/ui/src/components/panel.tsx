import * as React from "react"

import { cn } from "@allaboard/ui/lib/utils"

/**
 * Titled panel: a heading, a hairline, then the content edge to edge. Put `Rows bare`
 * or a table in it, or `PanelNote` when there is nothing to list.
 */
function Panel({
  as: Heading = "h2",
  title,
  description,
  status,
  actions,
  empty,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<"section">, "title"> & {
  /** `h3` under the title of a section. */
  as?: "h2" | "h3"
  title: React.ReactNode
  description?: React.ReactNode
  /** What waits, on the right, in the neutral blue of "En attente": "2 en attente". */
  status?: React.ReactNode
  actions?: React.ReactNode
  /** Nothing to show: the panel goes, the title and this line stay. */
  empty?: React.ReactNode
}) {
  if (empty) {
    return (
      <section data-slot="panel" className={className} {...props}>
        <div className="flex flex-wrap items-start justify-between gap-x-5 gap-y-3">
          <Heading className={cn("m-0 text-foreground", Heading === "h2" ? "text-heading" : "text-subheading")}>
            {title}
          </Heading>
          {actions}
        </div>
        <p className="mt-1 mb-0 text-[0.95rem] leading-relaxed text-muted-foreground">{empty}</p>
      </section>
    )
  }

  return (
    <section data-slot="panel" className={cn("surface-card overflow-hidden", className)} {...props}>
      <div
        className={cn(
          "flex flex-wrap justify-between gap-x-5 gap-y-3 px-(--gutter) py-5",
          status ? "items-baseline" : "items-start"
        )}
      >
        <div className="min-w-0">
          <Heading
            className={cn(
              "m-0 break-words text-foreground [&>a]:transition-colors [&>a]:duration-300 [&>a:hover]:text-primary",
              Heading === "h2" ? "text-heading" : "text-subheading"
            )}
          >
            {title}
          </Heading>
          {description ? (
            <div className="mt-1 text-sm leading-relaxed text-muted-foreground">{description}</div>
          ) : null}
        </div>
        {status ? <p className="m-0 text-meta text-ice">{status}</p> : null}
        {actions}
      </div>
      <div className="inset-rule">{children}</div>
    </section>
  )
}

/** One quiet line inside a Panel: an empty list, a footnote. */
function PanelNote({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="panel-note"
      className={cn("m-0 px-(--gutter) py-5 text-[0.95rem] leading-relaxed text-muted-foreground", className)}
      {...props}
    />
  )
}

export { Panel, PanelNote }
