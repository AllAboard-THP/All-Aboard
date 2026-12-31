"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Button } from "@allaboard/ui/components/button";

import { usePathname, useRouter } from "@/i18n/navigation";
import { patchUserProfile } from "@/lib/patch-user-profile";

/**
 * Asks a member whose account is older than the search whether they want to be
 * found (Docs/product/member-search.md). Until they answer, they are not.
 */
export function SearchableQuestion() {
  const t = useTranslations("members.question");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const pathname = usePathname();
  const mutation = useMutation({
    mutationFn: async (searchable: boolean) => {
      const result = await patchUserProfile({ searchable });
      if (!result.ok) throw new Error(result.code);
      return searchable;
    },
    onSuccess: (searchable) => {
      toast.success(t(searchable ? "yesDone" : "noDone"));
      router.refresh();
    },
    onError: () => {
      toast.error(tErrors("unknown"));
    },
  });

  // Conversations take the height of the screen: the question waits for another page.
  if (mutation.isSuccess || pathname.startsWith("/messages")) return null;

  return (
    <section
      aria-labelledby="searchable-question"
      className="surface-card mb-6 flex max-w-[46rem] flex-wrap items-center justify-between gap-x-6 gap-y-4 px-5 py-4 sm:mb-8"
      data-testid="searchable-question"
    >
      <div className="min-w-0 flex-[1_1_20rem]">
        <h2 id="searchable-question" className="m-0 text-sm font-[620] text-balance text-foreground">
          {t("title")}
        </h2>
        <p className="mt-1 mb-0 text-sm leading-relaxed text-copy">{t("description")}</p>
      </div>
      {/* The same weight for both answers: this is a consent, not a call to action. */}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate(true)}
        >
          {t("yes")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate(false)}
        >
          {t("no")}
        </Button>
      </div>
    </section>
  );
}
