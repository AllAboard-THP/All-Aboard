"use client";

import { useTranslations } from "next-intl";

import { Button } from "@allaboard/ui/components/button";
import { ChoiceRow } from "@allaboard/ui/components/choice-row";

import { Link, usePathname } from "@/i18n/navigation";
import { ADMIN_SUB_NAV, isAdminSubNavActive } from "@/lib/admin-sub-nav";

export function AdminSubNav() {
  const pathname = usePathname();
  const t = useTranslations("admin.nav");

  return (
    <nav
      aria-label={t("ariaLabel")}
      className="mt-6"
      data-testid="admin-sub-nav"
    >
      <ChoiceRow className="shadow-[inset_0_-1px_0_var(--line)] max-sm:pb-0">
        {ADMIN_SUB_NAV.map(({ href, navKey, exact }) => {
          const active = isAdminSubNavActive(pathname, href, exact);
          return (
            <Button
              key={href}
              variant="choice"
              size="sm"
              asChild
            >
              <Link href={href} aria-current={active ? "page" : undefined}>
                {t(navKey)}
              </Link>
            </Button>
          );
        })}
      </ChoiceRow>
    </nav>
  );
}
