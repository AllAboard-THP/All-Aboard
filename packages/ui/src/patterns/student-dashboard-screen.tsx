"use client";

import type { ComponentType, MouseEvent, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import {
  ArrowRight,
  Compass,
  Library,
  MessageSquare,
  Reply,
  User,
} from "lucide-react";

import { AllAboardLogoMark } from "../components/allaboard-logo-mark";
import { Button } from "../components/button";
import { Page, PageHeader } from "../components/page-header";
import { Panel, PanelNote } from "../components/panel";
import { Rows } from "../components/rows";
import { typeset, typesetTitle } from "../lib/typeset";
import { cn } from "../lib/utils";
import {
  studentDashboardFixtureFr,
  type DashboardActivityItem,
  type DashboardShortcut,
  type DashboardShortcutId,
  type DashboardTodoItem,
  type DashboardTodoKind,
  type StudentDashboardFixture,
} from "./fixtures/student-dashboard";
import {
  AppChromeBrand,
  AppChromeFooter,
  AppChromeHeader,
} from "./app-chrome-shell";
import { AppChromeSidebar } from "./app-chrome-sidebar";
import { AppChromeUserMenu } from "./app-chrome-user-menu";
import { AppSidebarProvider } from "./app-sidebar-provider";
import {
  APP_CHROME_HEADER_SIDEBAR_GRID_CLASS,
  APP_STAGE_CLASS,
  LANDING_EDGE_PADDING_CLASS,
} from "./landing-layout";
import {
  studentDashboardLabelsFr,
  type StudentDashboardLabels,
} from "./student-dashboard-labels";
import { AppAbstractBackground } from "./app-abstract-background";

export type StudentDashboardVariant = "standalone" | "content";

export type DashboardLinkProps = {
  href: string;
  className?: string;
  children: ReactNode;
  style?: React.CSSProperties;
  onClick?: (event: MouseEvent<HTMLElement>) => void;
};

const SHORTCUT_ICONS: Record<DashboardShortcutId, LucideIcon> = {
  subjects: Compass,
  resources: Library,
  profile: User,
};

const TODO_ICONS: Record<DashboardTodoKind, LucideIcon> = {
  helpRequest: Reply,
  message: MessageSquare,
  resource: Library,
};

const PRIMARY_CTA_HREF = "/help/new";
const FEED_HREF = "/feed";

function PrimaryCtaButton({
  label,
  LinkComponent,
  onNavigate,
}: {
  label: string;
  LinkComponent?: ComponentType<DashboardLinkProps>;
  onNavigate?: (href: string) => void;
}) {
  if (LinkComponent) {
    return (
      <Button asChild>
        <LinkComponent href={PRIMARY_CTA_HREF} className="inline-flex shrink-0">
          {label}
        </LinkComponent>
      </Button>
    );
  }

  return (
    <Button onClick={() => onNavigate?.(PRIMARY_CTA_HREF)}>
      {label}
    </Button>
  );
}

function DashboardStage({ children }: { children: ReactNode }) {
  return (
    <div className={cn(APP_STAGE_CLASS, "relative flex min-h-[100dvh] flex-col")}>
      <AppAbstractBackground />
      <div className="relative z-10 flex min-h-[100dvh] flex-col">{children}</div>
    </div>
  );
}

function DashboardNavLink({
  href,
  className,
  children,
  LinkComponent,
  onNavigate,
  style,
  ...slotProps
}: {
  href: string;
  className?: string;
  children: ReactNode;
  LinkComponent?: ComponentType<DashboardLinkProps>;
  onNavigate?: (href: string) => void;
  style?: React.CSSProperties;
}) {
  if (LinkComponent) {
    return (
      <LinkComponent {...slotProps} href={href} className={className} style={style}>
        {children}
      </LinkComponent>
    );
  }

  return (
    <button
      {...slotProps}
      type="button"
      className={className}
      style={style}
      onClick={() => onNavigate?.(href)}
    >
      {children}
    </button>
  );
}

function StudentDashboardTopHeader({
  labels,
  fixture,
  headerEnd,
}: {
  labels: StudentDashboardLabels;
  fixture: StudentDashboardFixture;
  headerEnd?: ReactNode;
}) {
  return (
    <AppChromeHeader
      layout="surface"
      className={cn(
        "sticky top-0 z-20 grid shrink-0 grid-cols-[1fr_auto]",
        APP_CHROME_HEADER_SIDEBAR_GRID_CLASS,
      )}
    >
      <div className="flex min-h-[4.25rem] shrink-0 items-center gap-3 overflow-visible px-3 sm:min-h-[4.75rem] sm:px-4">
        <AppChromeBrand brandName={labels.brandName} />
      </div>
      <div className="flex min-h-[4.25rem] flex-wrap items-center justify-end gap-2 px-3 sm:min-h-[4.75rem] sm:gap-3 sm:px-4 md:px-6 lg:px-8">
        {headerEnd}
        <AppChromeUserMenu
          userName={fixture.fullName}
          userInitials={fixture.initials}
        />
      </div>
    </AppChromeHeader>
  );
}

function DashboardHeader({
  labels,
  fixture,
  LinkComponent,
  onNavigate,
}: {
  labels: StudentDashboardLabels;
  fixture: StudentDashboardFixture;
  LinkComponent?: ComponentType<DashboardLinkProps>;
  onNavigate?: (href: string) => void;
}) {
  return (
    <PageHeader
      title={typeset(`${labels.header.greetingPrefix} ${fixture.firstName}${labels.header.greetingSuffix}`)}
      description={labels.header.subtitle}
      meta={
        <>
          <span>{fixture.dateLabel}</span>
          {fixture.summaryLine ? <span>{fixture.summaryLine}</span> : null}
        </>
      }
      actions={
        <PrimaryCtaButton
          label={labels.header.primaryCta}
          LinkComponent={LinkComponent}
          onNavigate={onNavigate}
        />
      }
    />
  );
}

/** One line that leads somewhere: icon, title, what is new, when. */
function DashboardRow({
  href,
  icon: Icon,
  title,
  detail,
  timeAgo,
  LinkComponent,
  onNavigate,
}: {
  href: string;
  /** What kind of thing it is, in a list that mixes several. */
  icon?: LucideIcon;
  title: string;
  detail?: ReactNode;
  timeAgo?: string;
  LinkComponent?: ComponentType<DashboardLinkProps>;
  onNavigate?: (href: string) => void;
}) {
  return (
    <DashboardNavLink
      href={href}
      LinkComponent={LinkComponent}
      onNavigate={onNavigate}
      className="group flex w-full cursor-pointer items-start gap-3.5 px-(--gutter) py-4 text-left"
    >
      {Icon ? <Icon className="mt-1 size-4 shrink-0 text-arrival-soft" aria-hidden /> : null}
      <span className="min-w-0 flex-1">
        <span className="text-subheading block font-[500] break-words text-foreground transition-colors duration-300 group-hover:text-primary">
          {typesetTitle(title)}
        </span>
        {detail ? <span className="mt-0.5 block text-sm leading-relaxed text-copy">{detail}</span> : null}
      </span>
      {timeAgo ? (
        <span className="mt-0.5 shrink-0 text-meta text-muted-foreground">{timeAgo}</span>
      ) : (
        <ArrowRight className="mt-1 size-4 shrink-0 text-primary" aria-hidden />
      )}
    </DashboardNavLink>
  );
}

function DashboardInboxPanel({
  labels,
  todos,
  overflowCount = 0,
  LinkComponent,
  onNavigate,
}: {
  labels: StudentDashboardLabels;
  todos: DashboardTodoItem[];
  overflowCount?: number;
  LinkComponent?: ComponentType<DashboardLinkProps>;
  onNavigate?: (href: string) => void;
}) {
  return (
    <Panel title={labels.inbox.title}>
      {todos.length > 0 ? (
        <>
          <Rows bare>
            {todos.map((item) => (
              <li key={item.id}>
                <DashboardRow
                  href={item.href}
                  icon={TODO_ICONS[item.kind]}
                  title={item.title}
                  detail={item.subtitle}
                  timeAgo={item.timeAgo}
                  LinkComponent={LinkComponent}
                  onNavigate={onNavigate}
                />
              </li>
            ))}
          </Rows>
          {overflowCount > 0 ? (
            <PanelNote className="inset-rule">{labels.inbox.overflow(overflowCount)}</PanelNote>
          ) : null}
        </>
      ) : (
        <PanelNote>
          {labels.inbox.empty}{" "}
          <DashboardNavLink
            href={FEED_HREF}
            LinkComponent={LinkComponent}
            onNavigate={onNavigate}
            className="link cursor-pointer"
          >
            {labels.inbox.emptyCta}
          </DashboardNavLink>
        </PanelNote>
      )}
    </Panel>
  );
}

function DashboardActivitySection({
  labels,
  items,
  LinkComponent,
  onNavigate,
}: {
  labels: StudentDashboardLabels;
  items: DashboardActivityItem[];
  LinkComponent?: ComponentType<DashboardLinkProps>;
  onNavigate?: (href: string) => void;
}) {
  return (
    <Panel
      title={labels.activity.title}
      actions={
        <DashboardNavLink
          href={FEED_HREF}
          LinkComponent={LinkComponent}
          onNavigate={onNavigate}
          className="link cursor-pointer text-sm"
        >
          {labels.activity.viewAll}
        </DashboardNavLink>
      }
    >
      {items.length > 0 ? (
        <Rows bare>
          {items.map((item) => (
            <li key={item.id}>
              <DashboardRow
                href={item.href}
                title={item.title}
                detail={item.excerpt ? <span className="line-clamp-2">{item.excerpt}</span> : undefined}
                timeAgo={item.timeAgo}
                LinkComponent={LinkComponent}
                onNavigate={onNavigate}
              />
            </li>
          ))}
        </Rows>
      ) : (
        <PanelNote>{labels.activity.empty}</PanelNote>
      )}
    </Panel>
  );
}

function DashboardShortcuts({
  labels,
  shortcuts,
  LinkComponent,
  onNavigate,
}: {
  labels: StudentDashboardLabels;
  shortcuts: DashboardShortcut[];
  LinkComponent?: ComponentType<DashboardLinkProps>;
  onNavigate?: (href: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {shortcuts.map((shortcut) => {
        const Icon = SHORTCUT_ICONS[shortcut.id];
        return (
          <Button key={shortcut.id} variant="outline" className="bg-background" asChild>
            <DashboardNavLink
              href={shortcut.href}
              LinkComponent={LinkComponent}
              onNavigate={onNavigate}
            >
              <Icon aria-hidden />
              {labels.shortcuts[shortcut.id]}
            </DashboardNavLink>
          </Button>
        );
      })}
    </div>
  );
}

function StudentDashboardFooter({
  labels,
  onDemoClick,
}: {
  labels: StudentDashboardLabels;
  onDemoClick: () => void;
}) {
  const year = new Date().getFullYear();
  const legalLinks = [
    { id: "cgu", label: labels.chrome.footerCgu },
    { id: "privacy", label: labels.chrome.footerPrivacy },
    { id: "legal", label: labels.chrome.footerLegal },
  ] as const;

  return (
    <AppChromeFooter className="relative z-10 shrink-0">
      <div
        className={cn(
          LANDING_EDGE_PADDING_CLASS,
          "flex flex-col items-center justify-between gap-4 md:flex-row",
        )}
      >
        <div className="flex flex-wrap items-center justify-center gap-2 text-sm text-muted-foreground sm:justify-start">
          <AllAboardLogoMark className="size-5" title={labels.brandName} />
          <span className="gradient-text font-semibold">{labels.brandName}</span>
          <span>{labels.chrome.footerRights(year)}</span>
        </div>
        <nav className="flex flex-wrap items-center justify-center gap-4" aria-label="Legal">
          {legalLinks.map((link) => (
            <button
              key={link.id}
              type="button"
              onClick={onDemoClick}
              className="cursor-pointer text-sm text-muted-foreground transition-colors duration-300 hover:text-primary"
            >
              {link.label}
            </button>
          ))}
        </nav>
      </div>
    </AppChromeFooter>
  );
}

function StudentDashboardMain({
  labels,
  fixture,
  LinkComponent,
  onNavigate,
}: {
  labels: StudentDashboardLabels;
  fixture: StudentDashboardFixture;
  LinkComponent?: ComponentType<DashboardLinkProps>;
  onNavigate?: (href: string) => void;
}) {
  const visibleTodos = fixture.todos.slice(0, 3);
  const overflowCount = Math.max(0, fixture.todos.length - visibleTodos.length);

  return (
    <Page>
      <DashboardHeader
        labels={labels}
        fixture={fixture}
        LinkComponent={LinkComponent}
        onNavigate={onNavigate}
      />

      <DashboardInboxPanel
        labels={labels}
        todos={visibleTodos}
        overflowCount={overflowCount}
        LinkComponent={LinkComponent}
        onNavigate={onNavigate}
      />

      <DashboardActivitySection
        labels={labels}
        items={fixture.recentActivity}
        LinkComponent={LinkComponent}
        onNavigate={onNavigate}
      />

      <DashboardShortcuts
        labels={labels}
        shortcuts={fixture.shortcuts}
        LinkComponent={LinkComponent}
        onNavigate={onNavigate}
      />
    </Page>
  );
}

export function StudentDashboardScreen({
  labels = studentDashboardLabelsFr,
  fixture = studentDashboardFixtureFr,
  onDemoAction,
  onNavigate,
  LinkComponent,
  headerEnd,
  variant = "standalone",
}: {
  labels?: StudentDashboardLabels;
  fixture?: StudentDashboardFixture;
  onDemoAction?: (message: string) => void;
  onNavigate?: (href: string) => void;
  LinkComponent?: ComponentType<DashboardLinkProps>;
  headerEnd?: ReactNode;
  /** `content` = main panels only (sidebar/header from AppShell). */
  variant?: StudentDashboardVariant;
}) {
  const handleDemoClick = () => {
    onDemoAction?.("Demo — legal links");
  };

  const handleNavigate = (href: string) => {
    if (LinkComponent) {
      return;
    }
    onNavigate?.(href);
    onDemoAction?.(`Navigate → ${href}`);
  };

  const main = (
    <StudentDashboardMain
      labels={labels}
      fixture={fixture}
      LinkComponent={LinkComponent}
      onNavigate={handleNavigate}
    />
  );

  if (variant === "content") {
    return main;
  }

  return (
    <DashboardStage>
      <AppSidebarProvider>
        <StudentDashboardTopHeader
          labels={labels}
          fixture={fixture}
          headerEnd={headerEnd}
        />

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <AppChromeSidebar
            activeId="dashboard"
            messageCount={fixture.badgeCounts?.messages}
            feedCount={fixture.badgeCounts?.feed}
            dashboardCount={fixture.badgeCounts?.dashboard}
          />

          <main className="relative z-10 min-w-0 flex-1 px-5 py-8 sm:px-8 lg:px-12 lg:py-10">{main}</main>
        </div>

        <StudentDashboardFooter labels={labels} onDemoClick={handleDemoClick} />
      </AppSidebarProvider>
    </DashboardStage>
  );
}
