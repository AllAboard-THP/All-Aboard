"use client";

import { PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { HoneycombCell } from "@allaboard/ui/components/subject";
import { usePathname } from "@/i18n/navigation";

import { SubjectRequestModal } from "@/components/features/subject-request-modal";

export function SubjectRequestExploreCard() {
  const pathname = usePathname();
  const t = useTranslations("subjectRequests");
  const [open, setOpen] = useState(false);

  return (
    <>
      <li data-testid="subject-request-explore-card">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="group flex h-full w-full cursor-pointer items-start gap-4 px-(--gutter) py-5 text-left transition-colors duration-300 hover:bg-accent"
          aria-label={t("exploreCardAria")}
        >
          <HoneycombCell open>
            <PlusIcon className="size-5" strokeWidth={1.6} />
          </HoneycombCell>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-subheading font-[560] text-foreground">{t("exploreCardTitle")}</span>
            <span className="mt-1 line-clamp-2 text-sm leading-relaxed text-pretty text-muted-foreground">
              {t("exploreCardDescription")}
            </span>
          </span>
        </button>
      </li>

      {open ? (
        <SubjectRequestModal
          open={open}
          onOpenChange={setOpen}
          returnTo={pathname}
        />
      ) : null}
    </>
  );
}
