import * as React from "react"

import { typesetTitle } from "@allaboard/ui/lib/typeset"
import { cn } from "@allaboard/ui/lib/utils"

/**
 * One panel, rows separated by hairlines: the landing's "Exemples dans le fil
 * d'entraide". Use it for a list of similar items instead of one card each.
 */
function Rows({
  bare = false,
  className,
  ...props
}: React.ComponentProps<"ul"> & {
  /** Inside a Card: the rows without a second panel. */
  bare?: boolean
}) {
  return (
    <ul
      data-slot="rows"
      className={cn("rows m-0 flex list-none flex-col p-0", !bare && "surface-card", className)}
      {...props}
    />
  )
}

/** Ring that opens a row. `on` fills it once the thing is settled: solved, accepted, validated. */
function Node({ on = false, color, className }: { on?: boolean; color?: string; className?: string }) {
  return (
    <span
      aria-hidden
      data-slot="node"
      className={cn("node", on && "node--on", className)}
      style={color ? ({ "--node": color } as React.CSSProperties) : undefined}
    />
  )
}

/**
 * Node, content, state: the three columns of a row on the landing. Only `head`
 * shares its line with the state; everything under it has the full width.
 */
function Row({
  as: Comp = "div",
  node,
  head,
  status,
  footer,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<"div">, "ref"> & {
  as?: "div" | "article"
  node?: React.ReactNode
  /** First line: `RowMeta` or `RowTitle`. */
  head?: React.ReactNode
  /** Short state, in mint, on the right. */
  status?: React.ReactNode
  /** Last line: `RowFooter`, or actions alone. */
  footer?: React.ReactNode
}) {
  const content = node ? "col-start-2" : "col-start-1"
  return (
    <Comp
      data-slot="row"
      className={cn(
        "grid items-baseline gap-x-3.5 px-(--gutter) py-5",
        node ? "grid-cols-[auto_minmax(0,1fr)_auto]" : "grid-cols-[minmax(0,1fr)_auto]",
        className
      )}
      {...props}
    >
      {node ? <span className="flex h-5 items-center">{node}</span> : null}
      {head ? <div className={cn("min-w-0", !status && "col-span-2", content)}>{head}</div> : null}
      {children ? (
        <div className={cn("min-w-0", (head || !status) && "col-span-2", content)}>{children}</div>
      ) : null}
      {status ? (
        <div
          className={cn(
            "row-start-1 flex items-baseline justify-end gap-x-3 text-right text-meta whitespace-nowrap text-primary",
            node ? "col-start-3" : "col-start-2"
          )}
        >
          {status}
        </div>
      ) : null}
      {footer ? <div className={cn("col-span-2 mt-2.5 min-w-0", content)}>{footer}</div> : null}
    </Comp>
  )
}

/** Title of a row. A link in it turns mint. */
function RowTitle({
  as: Comp = "h2",
  className,
  ...props
}: Omit<React.ComponentProps<"h2">, "ref"> & { as?: "h2" | "h3" | "h4" | "p" }) {
  return (
    <Comp
      data-slot="row-title"
      className={cn(
        "text-subheading m-0 font-[500] break-words text-foreground [&>a]:transition-colors [&>a]:duration-300 [&>a:hover]:text-primary",
        className
      )}
      {...props}
    />
  )
}

/** Excerpt under the title, one step smaller so that the title leads. */
function RowText({ className, children, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="row-text"
      className={cn("mt-1.5 mb-0 max-w-[34rem] text-sm leading-relaxed text-pretty text-copy", className)}
      {...props}
    >
      {typeof children === "string" ? typesetTitle(children) : children}
    </p>
  )
}

/** Quiet line: subject and tags above the title, author and date below. */
function RowMeta({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="row-meta"
      className={cn(
        "m-0 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-meta text-muted-foreground [&>a]:transition-colors [&>a]:duration-300 [&>a:hover]:text-primary [&>b]:font-normal",
        className
      )}
      {...props}
    />
  )
}

/**
 * Last line of a row (`footer`): who and when on the left, a middle dot between
 * them, what to do on the right. The facts wrap before the actions move.
 */
function RowFooter({
  meta,
  className,
  children,
}: {
  meta?: React.ReactNode
  className?: string
  /** Actions. */
  children?: React.ReactNode
}) {
  return (
    <div
      data-slot="row-footer"
      className={cn(
        "flex flex-wrap justify-between gap-x-5 gap-y-2 [align-items:last_baseline] [&>:nth-child(2)]:ml-auto",
        className
      )}
    >
      <RowMeta className="facts min-w-0 flex-[1_1_6rem] gap-x-0">{meta}</RowMeta>
      {children}
    </div>
  )
}

export { Node, Row, RowFooter, RowMeta, Rows, RowText, RowTitle }
