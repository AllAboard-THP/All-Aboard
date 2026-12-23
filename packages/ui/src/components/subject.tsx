import * as React from "react"
import {
  AtomIcon,
  BookOpenIcon,
  BracesIcon,
  BrainIcon,
  CloudIcon,
  CodeXmlIcon,
  DatabaseIcon,
  GemIcon,
  GitBranchIcon,
  type LucideIcon,
  ServerIcon,
  ShieldIcon,
  SmartphoneIcon,
  TerminalIcon,
  TrainFrontIcon,
  TypeIcon,
  WorkflowIcon,
} from "lucide-react"

import { cn } from "@allaboard/ui/lib/utils"

/** Icon names stored with the subjects. */
const SUBJECT_ICONS: Record<string, LucideIcon> = {
  atom: AtomIcon,
  book: BookOpenIcon,
  brain: BrainIcon,
  cloud: CloudIcon,
  code: CodeXmlIcon,
  database: DatabaseIcon,
  diagram: WorkflowIcon,
  gem: GemIcon,
  git: GitBranchIcon,
  js: BracesIcon,
  node: ServerIcon,
  python: TerminalIcon,
  shield: ShieldIcon,
  smartphone: SmartphoneIcon,
  train: TrainFrontIcon,
  ts: TypeIcon,
}

/** Subject name, a quiet word. In the corner of a discussion it takes the mint ink. */
function SubjectTag({
  name,
  className,
  ...props
}: Omit<React.ComponentProps<"span">, "children"> & { name: string }) {
  return (
    <span
      data-slot="subject-tag"
      className={cn("text-meta whitespace-nowrap text-copy", className)}
      {...props}
    >
      {name}
    </span>
  )
}

/**
 * One cell of the honeycomb. `open` leaves it dashed: there is room for
 * something. `level` (0 to 1) fills it with light: how much there is in it.
 * `lit` gives it `color`; in a link it lights up on hover.
 */
function HoneycombCell({
  open = false,
  lit = false,
  level = 0,
  color,
  className,
  children,
}: {
  open?: boolean
  lit?: boolean
  level?: number
  color?: string
  className?: string
  children?: React.ReactNode
}) {
  return (
    <span
      aria-hidden
      data-slot="honeycomb-cell"
      className={cn("honeycomb-cell", lit && "honeycomb-cell--lit", className)}
      style={
        {
          ...(color ? { "--node": color } : {}),
          ...(level > 0 ? { "--level": Math.min(1, level).toFixed(2) } : {}),
        } as React.CSSProperties
      }
    >
      <svg viewBox="0 0 50 56" fill="none">
        <path
          d="M25 1.5 48.5 14.8v26.4L25 54.5 1.5 41.2V14.8Z"
          strokeWidth="1.25"
          strokeLinejoin="round"
          strokeDasharray={open ? "5 5" : undefined}
          fillOpacity={open ? 0 : undefined}
        />
      </svg>
      {children}
    </span>
  )
}

/** A subject as one cell of the honeycomb. `lit` on the page of the subject itself. */
function SubjectCell({
  label,
  icon,
  color,
  lit,
  level,
  className,
}: {
  /** Two letters at most, used when `icon` is not a known name. */
  label: string
  icon?: string
  color?: string
  lit?: boolean
  level?: number
  className?: string
}) {
  const Icon = icon ? SUBJECT_ICONS[icon.trim().toLowerCase()] : undefined
  return (
    <HoneycombCell color={color} lit={lit} level={level} className={className}>
      {Icon ? (
        <Icon className="size-5" strokeWidth={1.6} />
      ) : (
        <span className="text-sm font-[620] tracking-tight">{label}</span>
      )}
    </HoneycombCell>
  )
}

export { HoneycombCell, SubjectCell, SubjectTag }
