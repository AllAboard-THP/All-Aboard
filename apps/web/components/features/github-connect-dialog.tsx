"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@allaboard/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@allaboard/ui/components/dialog";

import { githubConnectHref } from "@/lib/github-link";

/** Says what All-Aboard reads and keeps before the person leaves for GitHub. */
export function GithubConnectDialog() {
  const t = useTranslations("githubAccount");
  const [open, setOpen] = useState(false);
  // With its language, unlike the pathname of `next-intl`.
  const pathname = usePathname();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" data-testid="github-connect-open">
          {t("connect")}
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false} data-testid="github-connect-dialog">
        <DialogHeader className="text-left">
          <DialogTitle>{t("dialogTitle")}</DialogTitle>
          <DialogDescription>{t("dialogDescription")}</DialogDescription>
        </DialogHeader>
        <ul className="m-0 flex list-disc flex-col gap-2 pl-5 text-sm leading-relaxed text-copy">
          <li>{t("reads")}</li>
          <li>{t("keeps")}</li>
          <li>{t("public")}</li>
        </ul>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild>
            {/* A plain link: it leaves the site. */}
            <a href={githubConnectHref(pathname)} data-testid="github-connect-go">
              {t("continue")}
            </a>
          </Button>
          <Button type="button" variant="quiet" onClick={() => setOpen(false)}>
            {t("cancel")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
