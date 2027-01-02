"use client";

import { useLegacyLabels, useStorybookLocale } from "../i18n/storybook-locale";
import { cn } from "@allaboard/ui/lib/utils";

/** Same rule as the routing of `apps/web`: no prefix in French, `/en` in English. */
export function useLocalePath(): (path: string) => string {
  const locale = useStorybookLocale();
  return (path) => (locale === "fr" ? path : `/${locale}${path === "/" ? "" : path}`);
}

export const LEGAL_LINK_CLASS = "transition-colors duration-300 hover:text-primary";

/** Links to the legal pages. Every page of the site shows them in its footer. */
export function LegalLinks({ className }: { className?: string }) {
  const { footer } = useLegacyLabels();
  const localePath = useLocalePath();
  const links = [
    { path: "/legal/cgu", label: footer.cgu },
    { path: "/legal/privacy", label: footer.privacy },
    { path: "/legal/mentions", label: footer.legal },
  ];

  return (
    <nav
      aria-label={footer.legal}
      className={cn(
        "flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground",
        className,
      )}
    >
      {links.map(({ path, label }) => (
        <a key={path} href={localePath(path)} className={LEGAL_LINK_CLASS}>
          {label}
        </a>
      ))}
    </nav>
  );
}
