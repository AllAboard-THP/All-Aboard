"use client";

import type { ReactNode } from "react";

import {
  AppChromeBrand,
  AppChromeFooter,
  AppChromeFooterRow,
  AppChromeHeader,
  AppChromeHeaderRow,
} from "@allaboard/ui/patterns/app-chrome-shell";
import { AppAbstractBackground } from "@allaboard/ui/patterns/app-abstract-background";
import {
  APP_CHROME_HEADER_SIDEBAR_GRID_CLASS,
  APP_STAGE_CLASS,
} from "@allaboard/ui/patterns/landing-layout";
import { LegalLinks } from "@allaboard/ui/patterns/legal-links";
import { AppSidebarMobileTrigger } from "@allaboard/ui/patterns/app-sidebar";
import { AppSidebarProvider, useAppSidebar } from "@allaboard/ui/patterns/app-sidebar-provider";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@allaboard/ui/components/sheet";
import { AllAboardLogoMark } from "@allaboard/ui/components/allaboard-logo-mark";
import { cn } from "@allaboard/ui/lib/utils";
import { useTranslations } from "next-intl";

import { AppShellSidebarContent } from "@/components/features/app-shell-sidebar";
import { APP_HOME_PATH } from "@/lib/app-routes";
import type { SidebarBadgeCounts } from "@/lib/map-student-dashboard";
import { shouldShowAppSidebar } from "@/lib/app-shell-sidebar";
import { useLiveSidebarBadges } from "@/lib/use-live-sidebar-badges";
import { Link, usePathname } from "@/i18n/navigation";

type AppShellLayoutProps = {
  children: ReactNode;
  brandName: string;
  year: number;
  headerEnd?: ReactNode;
  sidebarBadges?: SidebarBadgeCounts;
  /** Signed in: the counters follow new and read messages live. */
  liveBadges?: boolean;
  isMentor?: boolean;
  isAdmin?: boolean;
};

function AppShellLayoutInner({
  children,
  brandName,
  year,
  headerEnd,
  sidebarBadges,
  liveBadges = false,
  isMentor = false,
  isAdmin = false,
}: AppShellLayoutProps) {
  const pathname = usePathname();
  const showSidebar = shouldShowAppSidebar(pathname);
  const { mobileOpen, setMobileOpen } = useAppSidebar();
  const t = useTranslations("studentDashboard.sidebar");

  const badges = useLiveSidebarBadges(sidebarBadges, liveBadges && showSidebar);

  const badgeProps = {
    messageCount: badges.messageCount,
    feedCount: badges.feedCount,
    dashboardCount: badges.dashboardCount,
    projectCount: badges.projectCount,
    missionCount: badges.missionCount,
    crewCount: badges.crewCount,
    isMentor,
    isAdmin,
  };

  return (
    <div className={cn(APP_STAGE_CLASS, "relative flex min-h-[100dvh] flex-col text-foreground")}>
      <AppAbstractBackground />
      <AppChromeHeader
        layout={showSidebar ? "surface" : "bar"}
        className={cn(
          "relative z-50 shrink-0",
          showSidebar && cn("sticky top-0 z-20 grid grid-cols-[1fr_auto]", APP_CHROME_HEADER_SIDEBAR_GRID_CLASS),
        )}
      >
        {showSidebar ? (
          <>
            <div className="flex min-h-[4.25rem] shrink-0 items-center gap-2 overflow-visible pl-3 sm:min-h-[4.75rem] sm:gap-3 sm:px-4">
              <AppSidebarMobileTrigger label={t("openMenu")} />
              <Link
                href={APP_HOME_PATH}
                className="-ml-1 shrink-0 rounded-lg text-left"
              >
                <AppChromeBrand brandName={brandName} />
              </Link>
            </div>
            <div className="flex min-h-[4.25rem] flex-wrap items-center justify-end gap-2 pr-5 pl-2 sm:min-h-[4.75rem] sm:gap-3 sm:px-8 lg:px-12">
              {headerEnd}
            </div>
          </>
        ) : (
          <AppChromeHeaderRow>
            <Link
              href={APP_HOME_PATH}
              className="-ml-1 shrink-0 rounded-lg text-left"
            >
              <AppChromeBrand brandName={brandName} />
            </Link>
            <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2 self-center sm:gap-4">
              {headerEnd}
            </div>
          </AppChromeHeaderRow>
        )}
      </AppChromeHeader>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {showSidebar ? <AppShellSidebarContent {...badgeProps} /> : null}
        <main
          id="main-content"
          className={cn(
            "relative z-10 min-w-0 flex-1 px-5 pt-5 pb-8 sm:px-8 sm:pt-8 lg:px-12 lg:py-10",
            !showSidebar && "w-full",
          )}
        >
          {showSidebar ? (
            children
          ) : (
            <div className="mx-auto w-full max-w-7xl pb-8">{children}</div>
          )}
        </main>
      </div>

      {showSidebar ? (
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent side="left" className="w-[min(100%,20rem)] gap-0 p-0">
            <SheetHeader className="border-b px-5 py-4 text-left">
              <SheetTitle className="text-base">{t("openMenu")}</SheetTitle>
            </SheetHeader>
            <AppShellSidebarContent forceExpanded className="!flex h-[calc(100dvh-4rem)] overflow-y-auto border-0" {...badgeProps} />
          </SheetContent>
        </Sheet>
      ) : null}

      <AppChromeFooter className="relative z-10 shrink-0">
        <AppChromeFooterRow>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <AllAboardLogoMark className="size-5" title={brandName} />
            <span className="gradient-text font-semibold">{brandName}</span>
            <span>© {year}</span>
          </div>
          <LegalLinks />
        </AppChromeFooterRow>
      </AppChromeFooter>
    </div>
  );
}

export function AppShellLayout(props: AppShellLayoutProps) {
  return (
    <AppSidebarProvider>
      <AppShellLayoutInner {...props} />
    </AppSidebarProvider>
  );
}
