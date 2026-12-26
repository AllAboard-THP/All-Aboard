"use client";

import type { LucideIcon } from "lucide-react";
import {
  ArrowRight,
  Bookmark,
  Calendar,
  Compass,
  Crown,
  GraduationCap,
  Home,
  Layers,
  LogOut,
  MessageCircle,
  MessagesSquare,
  Paperclip,
  Send,
  User,
  Zap,
} from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";

import { Avatar, AvatarFallback } from "../components/avatar";
import { AllAboardLogoMark } from "../components/allaboard-logo-mark";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../components/dropdown-menu";
import {
  legacyLabelsFr,
  type LegacyLabels,
  type LegacyNavLink,
} from "../i18n/legacy-labels";
import { SubjectCell, SubjectTag as PlainSubjectTag } from "../components/subject";
import { cn } from "@allaboard/ui/lib/utils";

import { AppChromeBrand, AppChromeHeader, AppChromeHeaderRow } from "./app-chrome-shell";
import {
  APP_CHROME_BRAND_MARK_CLASS,
  APP_CHROME_BRAND_WORDMARK_CLASS,
  LANDING_EDGE_PADDING_CLASS,
} from "./landing-layout";
import {
  legacySubjects,
  type LegacySubject,
} from "./fixtures/legacy-subjects";
import { legacyDemoToast } from "./legacy-story-feedback";

export type { LegacyLabels, LegacyNavLink } from "../i18n/legacy-labels";

const navIcons: Record<LegacyNavLink, LucideIcon> = {
  feed: Home,
  explore: Compass,
  resources: Bookmark,
  events: Calendar,
  messages: MessagesSquare,
};

export function BrandLogo({
  labels = legacyLabelsFr,
  className,
  markClassName,
  wordmarkClassName,
  showWordmark = true,
  tagline,
}: {
  labels?: LegacyLabels;
  className?: string;
  markClassName?: string;
  wordmarkClassName?: string;
  showWordmark?: boolean;
  /** Renders below the wordmark (e.g. landing header tagline). */
  tagline?: ReactNode;
}) {
  if (showWordmark && !tagline) {
    return (
      <AppChromeBrand
        brandName={labels.brandName}
        className={className}
        markClassName={markClassName}
        wordmarkClassName={wordmarkClassName}
      />
    );
  }

  return (
    <div className={cn("flex items-center gap-3", className)}>
      <AllAboardLogoMark
        className={markClassName ?? APP_CHROME_BRAND_MARK_CLASS}
        title={labels.brandName}
      />
      {tagline ? (
        <div className="flex min-w-0 flex-col gap-0.5">
          {showWordmark ? (
            <span className={APP_CHROME_BRAND_WORDMARK_CLASS}>{labels.brandName}</span>
          ) : null}
          {tagline}
        </div>
      ) : null}
    </div>
  );
}

/** Quiet line above a title. Sentence case: the landing has no capitals labels. */
export function Eyebrow({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p className={cn("text-label mt-0 mb-3 text-muted-foreground", className)}>
      {children}
    </p>
  );
}

/** Landing title: paper ink, then the accent in the mint gradient. */
export function GradientHeading({
  lead,
  line2Prefix,
  accent,
  accentPrimary,
  accentSecondary,
  className,
  allowWrap = false,
}: {
  lead: string;
  line2Prefix: string;
  accent: string;
  accentPrimary?: string;
  accentSecondary?: string;
  className?: string;
  /** When true, lines wrap inside narrow columns (e.g. landing grid). */
  allowWrap?: boolean;
}) {
  const lineClass = cn("block", allowWrap ? "text-balance" : "whitespace-nowrap");
  const splitAccent = accentPrimary != null && accentSecondary != null;

  return (
    <h1 className={cn("text-title m-0 text-foreground", className)}>
      <span className={lineClass}>{lead.trimEnd()}</span>
      <span className={lineClass}>
        {line2Prefix}
        <span className="arrival-text">
          {splitAccent ? accentPrimary : `${accent}.`}
        </span>
      </span>
      {splitAccent ? (
        <span className={lineClass}>
          <span className="arrival-text">{accentSecondary}.</span>
        </span>
      ) : null}
    </h1>
  );
}

const pillIcons = [Zap, MessageCircle, Layers] as const;

export function FeaturePill({
  label,
  iconIndex,
  size = "default",
  className,
}: {
  label: string;
  iconIndex: 0 | 1 | 2;
  size?: "default" | "lg";
  className?: string;
}) {
  const Icon = pillIcons[iconIndex];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 text-copy",
        size === "lg" ? "text-base" : "text-sm",
        className,
      )}
    >
      <Icon className="size-4 text-arrival-soft" aria-hidden />
      {label}
    </span>
  );
}

/** Subject name, with its icon when there is one. */
export function SubjectTag({
  name,
  accentColor,
  icon: Icon,
  className,
}: {
  name: string;
  accentColor: string;
  icon?: LucideIcon;
  className?: string;
}) {
  if (!Icon) {
    return <PlainSubjectTag name={name} className={className} />;
  }
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-meta font-[600] whitespace-nowrap text-copy",
        className,
      )}
    >
      <Icon className="size-3.5" style={{ color: accentColor }} aria-hidden />
      {name}
    </span>
  );
}

export function SubjectCard({
  subject,
  labels = legacyLabelsFr,
  className,
}: {
  subject: LegacySubject;
  labels?: LegacyLabels;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={cn(
        "surface-card surface-link flex w-full cursor-pointer items-start gap-4 p-5 text-left",
        className,
      )}
      onClick={() => legacyDemoToast(subject.name)}
    >
      <SubjectCell
        label={subject.name.slice(0, 2)}
        color={subject.accentColor}
      />
      <span className="min-w-0 flex-1">
        <span className="text-subheading block text-foreground">{subject.name}</span>
        <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">
          {subject.description}
        </span>
        <span className="mt-2 flex items-center justify-between text-meta text-primary">
          {labels.subjectCard.requests(subject.requestCount)}
          <ArrowRight className="size-4" aria-hidden />
        </span>
      </span>
    </button>
  );
}

export function ProposeSubjectCard({
  labels = legacyLabelsFr,
  className,
  onProposeClick,
}: {
  labels?: LegacyLabels;
  className?: string;
  onProposeClick?: () => void;
}) {
  return (
    <button
      type="button"
      className={cn(
        "surface-link flex w-full cursor-pointer items-start gap-4 rounded-xl border border-dashed border-rail p-5 text-left",
        className,
      )}
      onClick={() =>
        onProposeClick
          ? onProposeClick()
          : legacyDemoToast(labels.subjectCard.proposeTitle)
      }
    >
      <SubjectCell label="+" />
      <span className="min-w-0 flex-1">
        <span className="text-subheading block text-foreground">
          {labels.subjectCard.proposeTitle}
        </span>
        <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">
          {labels.subjectCard.proposeDescription}
        </span>
        <span className="mt-2 flex items-center justify-between text-meta text-primary">
          {labels.subjectCard.proposeAction}
          <Send className="size-4" aria-hidden />
        </span>
      </span>
    </button>
  );
}

export function SubjectCardGrid({
  labels = legacyLabelsFr,
  className,
  onProposeSubjectClick,
}: {
  labels?: LegacyLabels;
  className?: string;
  onProposeSubjectClick?: () => void;
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3",
        className,
      )}
    >
      {legacySubjects.map((subject) => (
        <SubjectCard key={subject.slug} subject={subject} labels={labels} />
      ))}
      <ProposeSubjectCard
        labels={labels}
        onProposeClick={onProposeSubjectClick}
      />
    </div>
  );
}

/** Canonical legal routes for a future apps/web port (`/legal/cgu`, etc.). */
export type LegacyLegalLinkKey = "cgu" | "privacy" | "legal";

const LEGAL_LINK_HREFS: Record<LegacyLegalLinkKey, string> = {
  cgu: "/legal/cgu",
  privacy: "/legal/privacy",
  legal: "/legal/mentions",
};

export function AppFooter({
  labels = legacyLabelsFr,
  className,
  edgeToEdge = true,
  edgePaddingClassName = LANDING_EDGE_PADDING_CLASS,
  onLegalLinkClick,
}: {
  labels?: LegacyLabels;
  className?: string;
  /** Full-width row with landing edge padding (default, matches landing shell). */
  edgeToEdge?: boolean;
  edgePaddingClassName?: string;
  onLegalLinkClick?: (key: LegacyLegalLinkKey) => void;
}) {
  const year = new Date().getFullYear();
  const links: { key: LegacyLegalLinkKey; label: string }[] = [
    { key: "cgu", label: labels.footer.cgu },
    { key: "privacy", label: labels.footer.privacy },
    { key: "legal", label: labels.footer.legal },
  ];

  return (
    <footer className={className}>
      <div
        className={
          edgeToEdge
            ? cn(
                "flex w-full flex-col items-center justify-between gap-4 md:flex-row",
                edgePaddingClassName,
              )
            : "mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 sm:px-6 md:flex-row lg:px-8"
        }
      >
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <AllAboardLogoMark className="size-5" title={labels.brandName} />
          <span className="gradient-text font-semibold">{labels.brandName}</span>
          <span>{labels.footer.rights(year)}</span>
        </div>
        <nav
          aria-label="Legal"
          className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground"
        >
          {links.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              className="cursor-pointer transition-colors duration-300 hover:text-primary"
              title={LEGAL_LINK_HREFS[key]}
              onClick={() =>
                onLegalLinkClick
                  ? onLegalLinkClick(key)
                  : legacyDemoToast(label)
              }
            >
              {label}
            </button>
          ))}
        </nav>
      </div>
    </footer>
  );
}

export function AppNavBar({
  activeLink = "feed",
  messageCount = 0,
  userName = "Admin AllAboard",
  userEmail = "",
  userInitials = "AA",
  isAdmin = true,
  isMentor = false,
  userMenuOpen = false,
  showMainNav = true,
  showUserMenu = true,
  labels = legacyLabelsFr,
  className,
}: {
  activeLink?: LegacyNavLink;
  messageCount?: number;
  userName?: string;
  userEmail?: string;
  userInitials?: string;
  isAdmin?: boolean;
  isMentor?: boolean;
  userMenuOpen?: boolean;
  /** Main nav links (feed, explore, …). Brand block stays visible when false. */
  showMainNav?: boolean;
  showUserMenu?: boolean;
  labels?: LegacyLabels;
  className?: string;
}) {
  const [currentLink, setCurrentLink] = useState(activeLink);

  useEffect(() => {
    setCurrentLink(activeLink);
  }, [activeLink]);

  return (
    <AppChromeHeader layout="bar" className={className}>
      <AppChromeHeaderRow>
        <BrandLogo labels={labels} className="min-w-0 shrink-0" />
        {showMainNav || showUserMenu ? (
          <div className="ml-auto flex shrink-0 items-center gap-2 self-center sm:gap-4">
            {showMainNav ? (
              <nav
                aria-label="Main"
                className="hidden items-center gap-6 md:flex"
              >
                {(Object.keys(navIcons) as LegacyNavLink[]).map((link) => {
                  const Icon = navIcons[link];
                  const active = currentLink === link;

                  return (
                    <button
                      key={link}
                      type="button"
                      className={cn(
                        "relative flex items-center gap-2 text-sm font-medium transition-colors",
                        active
                          ? "text-primary"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                      onClick={() => setCurrentLink(link)}
                    >
                      <Icon className="size-4" />
                      {labels.nav[link]}
                      {link === "messages" && messageCount > 0 ? (
                        <span className="absolute -top-2 -right-3 flex size-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-[620] text-primary-foreground">
                          {messageCount}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </nav>
            ) : null}
            {showUserMenu ? (
              <UserMenu
                userName={userName}
                userEmail={userEmail}
                userInitials={userInitials}
                isAdmin={isAdmin}
                isMentor={isMentor}
                defaultOpen={userMenuOpen}
                labels={labels}
              />
            ) : null}
          </div>
        ) : null}
      </AppChromeHeaderRow>
    </AppChromeHeader>
  );
}

export function UserMenu({
  userName,
  userEmail,
  userInitials = "U",
  isAdmin = false,
  isMentor = false,
  defaultOpen = false,
  labels = legacyLabelsFr,
}: {
  userName: string;
  userEmail?: string;
  userInitials?: string;
  isAdmin?: boolean;
  isMentor?: boolean;
  defaultOpen?: boolean;
  labels?: LegacyLabels;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button type="button" className="cursor-pointer rounded-full">
          <Avatar className="size-10 border border-arrival-line">
            <AvatarFallback>{userInitials}</AvatarFallback>
          </Avatar>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <div className="mb-1.5 border-b border-border px-2.5 py-2">
          <p className="text-sm font-semibold">{userName}</p>
          {userEmail ? (
            <p className="text-xs text-muted-foreground">{userEmail}</p>
          ) : null}
        </div>
        <DropdownMenuItem onSelect={() => legacyDemoToast(labels.userMenu.profile)}>
          <User data-icon="inline-start" />
          {labels.userMenu.profile}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => legacyDemoToast(labels.userMenu.myPosts)}>
          <Paperclip data-icon="inline-start" />
          {labels.userMenu.myPosts}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => legacyDemoToast(labels.userMenu.bookmarks)}>
          <Bookmark data-icon="inline-start" />
          {labels.userMenu.bookmarks}
        </DropdownMenuItem>
        {isMentor ? (
          <>
            <DropdownMenuSeparator className="my-1.5" />
            <DropdownMenuItem
              className="font-medium text-primary"
              onSelect={() => legacyDemoToast(labels.userMenu.mentorSpace)}
            >
              <GraduationCap data-icon="inline-start" />
              {labels.userMenu.mentorSpace}
            </DropdownMenuItem>
          </>
        ) : null}
        {isAdmin ? (
          <>
            <DropdownMenuSeparator className="my-1.5" />
            <DropdownMenuItem
              className="font-medium text-primary"
              onSelect={() => legacyDemoToast(labels.userMenu.adminDashboard)}
            >
              <Crown data-icon="inline-start" />
              {labels.userMenu.adminDashboard}
            </DropdownMenuItem>
          </>
        ) : null}
        <DropdownMenuSeparator className="my-1.5" />
        <DropdownMenuItem
          variant="destructive"
          onSelect={() => legacyDemoToast(labels.userMenu.signOut)}
        >
          <LogOut data-icon="inline-start" />
          {labels.userMenu.signOut}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
