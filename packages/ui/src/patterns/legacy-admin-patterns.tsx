"use client";

import type { LucideIcon } from "lucide-react";
import {
  BookOpen,
  Calendar,
  Crown,
  Inbox,
  Mail,
  Shield,
  Trash2,
  Users,
} from "lucide-react";

import {
  legacyLabelsFr,
  type LegacyLabels,
} from "../i18n/legacy-labels";
import { Badge } from "../components/badge";
import { cn } from "@allaboard/ui/lib/utils";
import { Stat, StatStrip } from "../components/stat-strip";
import { SURFACE_CARD_CLASS } from "./landing-layout";
import { legacyDemoToast } from "./legacy-story-feedback";

type AdminActionTone = "primary" | "yellow" | "emerald" | "accent" | "orange";

export function AdminActionButton({
  label,
  icon: Icon,
  tone = "primary",
  badge,
  className,
}: {
  label: string;
  icon: LucideIcon;
  tone?: AdminActionTone;
  badge?: number;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={cn(
        "surface-link flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-secondary p-4 text-left text-sm font-[600] text-foreground hover:text-primary",
        className,
      )}
      onClick={() => legacyDemoToast(label)}
    >
      <Icon className="size-4 shrink-0" />
      <span>{label}</span>
      {badge && badge > 0 ? (
        <Badge variant={tone === "orange" ? "destructive" : "count"} className="ml-auto">
          {badge}
        </Badge>
      ) : null}
    </button>
  );
}

export function AdminStatsGrid({
  labels = legacyLabelsFr,
  flaggedCount = 1,
}: {
  labels?: LegacyLabels;
  flaggedCount?: number;
}) {
  const stats = labels.admin.stats;

  return (
    <StatStrip>
      <Stat value={312} label={stats.posts} />
      <Stat value={184} label={stats.users} />
      <Stat value={4} label={stats.subjectRequests} active />
      <Stat value={7} label={stats.pendingResources} active />
      <Stat value={flaggedCount} label={stats.moderation} active={flaggedCount > 0} />
    </StatStrip>
  );
}

export function AdminActionGrid({
  labels = legacyLabelsFr,
}: {
  labels?: LegacyLabels;
}) {
  const actions = labels.admin.actions;

  return (
    <div className={cn(SURFACE_CARD_CLASS, "p-(--gutter)")}>
      <h2 className="mt-0 mb-5 text-heading">{labels.admin.actionsTitle}</h2>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <AdminActionButton label={actions.managePosts} icon={Trash2} />
        <AdminActionButton label={actions.viewUsers} icon={Users} />
        <AdminActionButton label={actions.sendMessage} icon={Mail} />
        <AdminActionButton
          label={actions.subjectRequests}
          icon={Inbox}
          tone="yellow"
          badge={4}
        />
        <AdminActionButton
          label={actions.createAdmin}
          icon={Crown}
          tone="yellow"
        />
        <AdminActionButton
          label={actions.validateResources}
          icon={BookOpen}
          tone="emerald"
          badge={7}
        />
        <AdminActionButton
          label={actions.events}
          icon={Calendar}
          tone="accent"
          badge={2}
        />
        <AdminActionButton
          label={actions.moderation}
          icon={Shield}
          tone="orange"
          badge={1}
        />
      </div>
    </div>
  );
}
