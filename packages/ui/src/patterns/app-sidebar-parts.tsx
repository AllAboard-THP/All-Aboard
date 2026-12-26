"use client";

import type { LucideIcon } from "lucide-react";
import { ChevronDown } from "lucide-react";
import type { ComponentType, ReactNode, MouseEvent } from "react";

import { cn } from "../lib/utils";
import type { AppSidebarContextPanel } from "./app-sidebar-nav";
import type { AppSidebarLinkProps } from "./app-sidebar";

export function AppSidebarDrawerSection({
  id,
  label,
  open,
  onToggle,
  expanded,
  prefersReducedMotion,
  children,
}: {
  id: string;
  label: string;
  open: boolean;
  onToggle: () => void;
  expanded: boolean;
  prefersReducedMotion: boolean;
  children: ReactNode;
}) {
  if (!expanded) {
    return <div className="hidden" aria-hidden />;
  }

  return (
    <section className="app-sidebar-drawer-section" data-sidebar-section={id}>
      <button
        type="button"
        className="app-sidebar-interactive ml-3 flex items-center gap-1.5 rounded-md px-[calc(0.75rem+1px)] py-1.5 text-left text-label text-muted-foreground transition-colors duration-150 hover:text-foreground"
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation();
          onToggle();
        }}
      >
        <span>{label}</span>
        <ChevronDown
          className={cn(
            "size-3.5 transition-transform",
            prefersReducedMotion ? "" : "duration-300",
            open ? "rotate-180" : "rotate-0",
          )}
          aria-hidden
        />
      </button>
      <div
        className={cn("app-sidebar-drawer", open && "app-sidebar-drawer--open")}
        aria-hidden={!open}
      >
        <div className="app-sidebar-drawer__inner">
          <div className="space-y-1 px-1 pb-2 pt-1">{children}</div>
        </div>
      </div>
    </section>
  );
}

export function AppSidebarRailItem({
  item,
  expanded,
  badge,
  showDot,
  onItemClick,
  LinkComponent,
  staggerIndex,
}: {
  item: { id: string; label: string; icon: LucideIcon; href?: string; active?: boolean };
  expanded: boolean;
  badge?: number;
  showDot?: boolean;
  onItemClick?: (id: string) => void;
  LinkComponent?: ComponentType<AppSidebarLinkProps>;
  staggerIndex: number;
}) {
  const Icon = item.icon;
  const className = cn(
    "app-sidebar-interactive app-sidebar-nav-item nav-entry relative flex items-center py-2 text-left text-[0.92rem]",
    expanded ? "ml-2 gap-3 px-3" : "justify-center px-0",
    item.active && "nav-entry--active font-medium",
  );

  const stopShellToggle = (event: MouseEvent) => {
    event.stopPropagation();
  };

  const content = (
    <>
      <span className="relative shrink-0">
        <Icon className="size-4" aria-hidden />
        {showDot ? (
          <span
            className="node node--on absolute -top-1 -right-1"
            aria-hidden
          />
        ) : null}
      </span>
      {expanded ? <span className="min-w-0 truncate">{item.label}</span> : null}
      {expanded && badge && badge > 0 ? (
        <span className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[0.72rem] leading-5 font-[620] text-primary-foreground tabular-nums">
          {badge > 99 ? "99+" : badge}
        </span>
      ) : null}
      {!expanded && badge && badge > 0 ? (
        <span className="absolute top-1 right-1 size-1.5 rounded-full bg-primary" aria-hidden />
      ) : null}
    </>
  );

  const style = { ["--sidebar-stagger-index" as string]: staggerIndex };

  if (item.href && LinkComponent) {
    return (
      <LinkComponent
        href={item.href}
        className={className}
        style={style}
        title={expanded ? undefined : item.label}
        aria-current={item.active ? "page" : undefined}
        aria-label={expanded ? undefined : item.label}
        onClick={stopShellToggle}
      >
        {content}
      </LinkComponent>
    );
  }

  return (
    <button
      type="button"
      className={className}
      style={style}
      title={expanded ? undefined : item.label}
      aria-label={expanded ? undefined : item.label}
      onClick={(event) => {
        stopShellToggle(event);
        onItemClick?.(item.id);
      }}
    >
      {content}
    </button>
  );
}

export function AppSidebarContextPanelSection({
  panel,
  linkLabels,
  currentHref,
  expanded,
  LinkComponent,
  onItemClick,
}: {
  panel: AppSidebarContextPanel;
  linkLabels: Record<string, string>;
  currentHref?: string;
  expanded: boolean;
  LinkComponent?: ComponentType<AppSidebarLinkProps>;
  onItemClick?: (id: string) => void;
}) {
  if (!expanded) {
    return null;
  }

  return (
    <section
      className="app-sidebar-context-panel mx-3 mt-4 border-t border-border pt-4"
      aria-label={panel.title}
    >
      <div className="px-[calc(0.75rem+1px)] pb-2">
        <p className="m-0 text-label text-muted-foreground">{panel.title}</p>
      </div>
      <ul className="m-0 list-none space-y-0.5 p-0">
        {panel.links.map((link) => {
          const label = linkLabels[link.id];
          if (!label) {
            return null;
          }

          const current = Boolean(link.href) && link.href === currentHref;
          const className = cn(
            "app-sidebar-interactive nav-entry block px-3 py-1.5 text-left text-sm",
            current ? "text-primary" : "text-muted-foreground",
          );

          const stopShellToggle = (event: MouseEvent) => {
            event.stopPropagation();
          };

          if (link.href && LinkComponent) {
            return (
              <li key={link.id}>
                <LinkComponent
                  href={link.href}
                  className={className}
                  aria-current={current ? "page" : undefined}
                  onClick={stopShellToggle}
                >
                  {label}
                </LinkComponent>
              </li>
            );
          }

          return (
            <li key={link.id}>
              <button
                type="button"
                className={className}
                onClick={(event) => {
                  stopShellToggle(event);
                  onItemClick?.(link.id);
                }}
              >
                {label}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
