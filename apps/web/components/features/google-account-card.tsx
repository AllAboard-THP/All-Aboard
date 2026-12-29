"use client";

import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";

import { Button } from "@allaboard/ui/components/button";
import { SectionHeader } from "@allaboard/ui/components/page-header";

import {
  fetchGoogleAccount,
  GOOGLE_ACCOUNT_QUERY_KEY,
  GOOGLE_CONNECT_HREF,
  googleResultOf,
} from "@/lib/google-link";

/**
 * Google sign-in of the member, on `/profile` (ADR 0007). The way to link an
 * account whose address was never proven. Hidden when Google is not configured.
 */
export function GoogleAccountCard() {
  const t = useTranslations("googleAccount");
  const result = googleResultOf(useSearchParams().get("google"));
  const { data } = useQuery({
    queryKey: GOOGLE_ACCOUNT_QUERY_KEY,
    queryFn: fetchGoogleAccount,
  });

  // An API one version behind, or a failure: the section would be of no use.
  if (!data || (!data.configured && !data.account)) return null;
  const { account } = data;

  return (
    <section
      className="grid gap-4 border-t border-border pt-6"
      data-testid="google-account-card"
    >
      <SectionHeader title={t("title")} description={t("description")} />
      {account ?
        <p className="m-0 text-sm break-words">
          {account.email ? t("connectedAs", { email: account.email }) : t("connected")}
        </p>
      : <div>
          <Button asChild variant="outline" size="sm">
            {/* A plain link: it leaves the site. */}
            <a href={GOOGLE_CONNECT_HREF} data-testid="google-connect">
              {t("connect")}
            </a>
          </Button>
        </div>
      }
      {result && (result === "linked") === Boolean(account) ?
        <p
          className={`m-0 text-sm ${result === "linked" ? "text-primary" : "text-destructive"}`}
          role={result === "linked" ? "status" : "alert"}
        >
          {t(`result.${result}`)}
        </p>
      : null}
    </section>
  );
}
