import * as React from "react"

import { cn } from "@allaboard/ui/lib/utils"

/** Widths of a page. They share the same left edge. */
const PAGE_WIDTH = {
  /** A text, a form, a list: the ribbon keeps the right of the screen. */
  reading: "max-w-[46rem]",
  /** The same column, except for one `PageColumns`, which goes over the ribbon. */
  aside: "[&>*:not([data-slot=page-columns])]:max-w-[46rem]",
  /** Several columns or a table. */
  wide: "max-w-none",
} as const

/** Outer frame of a page: same gutters, same top, same left edge everywhere. */
function Page({
  width = "reading",
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & { width?: keyof typeof PAGE_WIDTH }) {
  return (
    <div data-slot="page" className="mx-auto w-full max-w-[82rem]">
      <div
        data-width={width}
        className={cn("animate-fade-in flex w-full flex-col gap-6 pb-10 sm:gap-8", PAGE_WIDTH[width], className)}
        {...props}
      >
        {children}
      </div>
    </div>
  )
}

/**
 * The content of an `aside` page: what the page is about, and an `<aside>` that
 * sits on the ribbon, level with it. On a narrower screen they follow the order
 * of the markup: put the aside first when it is what to look at first.
 */
function PageColumns({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="page-columns"
      className={cn(
        "flex flex-col gap-6 sm:gap-8 xl:grid xl:grid-cols-[minmax(0,46rem)_minmax(17rem,1fr)] xl:items-start xl:gap-x-7 xl:[&>*]:col-start-1 xl:[&>aside]:col-start-2 xl:[&>aside]:row-start-1 xl:[&>aside]:max-w-[20rem]",
        className
      )}
      {...props}
    />
  )
}

/**
 * Opens a page the way a chapter opens on the landing: a rule, a tight title,
 * one lead paragraph. The honey reflection crosses the title once. The actions
 * sit on the line of the title.
 */
function PageHeader({
  title,
  description,
  descriptionOnPhone = true,
  leading,
  back,
  status,
  meta,
  actions,
  titleTestId,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<"header">, "title"> & {
  title: React.ReactNode
  description?: React.ReactNode
  /** False when it only introduces the list: on a phone the list comes sooner. */
  descriptionOnPhone?: boolean
  /** Avatar or subject cell, left of the title. */
  leading?: React.ReactNode
  /** Link to the parent page, bare: the header draws the arrow. */
  back?: React.ReactNode
  /** States of the thing, in their colours. */
  status?: React.ReactNode
  /** Author, date, counters: a middle dot goes between them. */
  meta?: React.ReactNode
  actions?: React.ReactNode
  titleTestId?: string
}) {
  const below = leading ? "max-sm:col-span-2 sm:col-start-2 md:col-span-2" : "md:col-span-2"
  return (
    <header data-slot="page-header" className={className} {...props}>
      {back ? <div className="back-link mb-4 text-sm">{back}</div> : null}
      {/* The rule sits on the title, as on the landing, which has none on a phone. */}
      <div className="chapter-rule chapter-rule--honey pt-6 max-sm:pt-0">
        {/* The actions share the line of the title, the text below takes the full width.
            On a phone an avatar stays beside the title alone, and the actions come last. */}
        <div
          className={cn(
            "grid gap-x-4 sm:gap-x-5",
            leading
              ? "grid-cols-[auto_minmax(0,1fr)] max-sm:items-center md:grid-cols-[auto_minmax(0,1fr)_auto]"
              : "grid-cols-[minmax(0,1fr)] md:grid-cols-[minmax(0,1fr)_auto]"
          )}
        >
          {leading ? <div className="sm:row-span-4">{leading}</div> : null}
          {/* The ink is a clipped background: room for the accent of a capital, as in "Équipe". */}
          <h1
            className="text-title honey-title m-0 -mt-[0.12em] pt-[0.12em] text-balance break-words text-foreground max-sm:max-w-[19rem]"
            data-testid={titleTestId}
          >
            {title}
          </h1>
          {description ? (
            <p
              className={cn(
                "text-lead mt-3 mb-0 max-w-[38rem] text-pretty text-copy max-sm:max-w-[19rem]",
                descriptionOnPhone ? undefined : "max-sm:hidden",
                below
              )}
            >
              {description}
            </p>
          ) : null}
          {status || meta ? (
            <div
              className={cn(
                "mt-3 grid gap-y-1 text-sm leading-normal text-muted-foreground max-sm:max-w-[19rem] [&_[data-slot=badge]]:text-[length:inherit]",
                below
              )}
            >
              {status ? <div className="facts">{status}</div> : null}
              {meta ? <div className="facts">{meta}</div> : null}
            </div>
          ) : null}
          {actions ? (
            <div
              className={cn(
                "mt-5 flex flex-wrap items-center gap-2 max-sm:[&>*:not(:only-child)]:grow md:row-start-1 md:mt-0 md:justify-end md:self-start md:pt-0.5 [&_[data-variant=outline]]:bg-card",
                leading ? "max-sm:col-span-2 sm:col-start-2 md:col-start-3" : "md:col-start-2"
              )}
            >
              {actions}
            </div>
          ) : null}
        </div>
      </div>
      {children}
    </header>
  )
}

/** Title of a section inside a page, with an optional action on the right. */
function SectionHeader({
  title,
  description,
  count,
  actions,
  id,
  className,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  /** How many there are, quietly after the title. */
  count?: number
  actions?: React.ReactNode
  id?: string
  className?: string
}) {
  return (
    <div
      data-slot="section-header"
      className={cn("flex flex-wrap items-end justify-between gap-x-6 gap-y-2", className)}
    >
      <div className="min-w-0">
        <h2 id={id} className="text-heading m-0 text-balance text-foreground">
          {title}
          {count ? (
            <span className="ml-2 font-normal text-muted-foreground tabular-nums">{count}</span>
          ) : null}
        </h2>
        {description ? (
          <p className="mt-1.5 mb-0 text-sm leading-relaxed text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions}
    </div>
  )
}

export { Page, PageColumns, PageHeader, SectionHeader }
