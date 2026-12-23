"use client";

import { useTranslations } from "next-intl";

import { Button } from "@allaboard/ui/components/button";

import { Link } from "@/i18n/navigation";

export function AppShellAuthActions() {
  const t = useTranslations("userMenu");

  return (
    <div
      className="flex items-center gap-1 sm:gap-2"
      data-slot="auth-actions"
      data-testid="app-shell-auth-actions"
    >
      <Button variant="ghost" size="sm" className="max-sm:px-2 max-sm:text-[0.81rem]" asChild>
        <Link href="/login">{t("login")}</Link>
      </Button>
      <Button size="sm" className="max-sm:px-2.5 max-sm:text-[0.81rem]" asChild>
        <Link href="/register">{t("register")}</Link>
      </Button>
    </div>
  );
}
