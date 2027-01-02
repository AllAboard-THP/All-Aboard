"use client";

import type { ProjectRepoCheck } from "@allaboard/types";
import { useMutation } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";

import { Button } from "@allaboard/ui/components/button";

import { GithubConnectDialog } from "@/components/features/github-connect-dialog";
import { useRouter } from "@/i18n/navigation";
import { githubResultOf } from "@/lib/github-link";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";
import { checkProjectRepository } from "@/lib/project-client";

/**
 * What a member of the team alone reads about their own proof, and what they can
 * do (slices 14 and 15). The owner's is a badge, a co-contributor's is next to their name.
 */
export function ProjectMyRepoProof({
  projectId,
  check,
  isOwner,
}: {
  projectId: string;
  check: ProjectRepoCheck;
  isOwner: boolean;
}) {
  const t = useTranslations("projects.repo");
  const tAccount = useTranslations("githubAccount");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const result = githubResultOf(useSearchParams().get("github"));

  const { mutate, isPending, error } = useMutation({
    mutationFn: () => checkProjectRepository(projectId),
    onSuccess: () => router.refresh(),
  });

  // Back from GitHub: the badge now, not in a few minutes.
  const asked = useRef(false);
  const fresh = result === "linked" && check.status === "pending";
  useEffect(() => {
    if (!fresh || asked.current) return;
    asked.current = true;
    mutate();
  }, [fresh, mutate]);

  const errorText =
    !error ? null
    : !(error instanceof ApiRequestError) ? tErrors("unknown")
    : error.code === "rate_limited" ? t("checkLimit")
    : tErrors(mapApiError({ status: error.status, body: { error: error.code } }));

  return (
    <div className="mt-3 flex flex-col items-start gap-2" data-testid="project-my-repo-proof">
      {check.status === "not_connected" ?
        <>
          <p className="m-0 text-sm leading-relaxed text-copy">{t(isOwner ? "prove" : "proveTeam")}</p>
          <GithubConnectDialog />
          {result && result !== "linked" ?
            <p className="m-0 text-sm text-destructive" role="alert">
              {tAccount(`result.${result}`)}
            </p>
          : null}
        </>
      : <>
          {check.status === "pending" ?
            <p className="m-0 text-sm text-copy" role="status">
              {t("pending")}
            </p>
          : check.reason ?
            <p className="m-0 text-sm leading-relaxed text-copy" data-testid="project-repo-reason">
              {t(`reason.${check.reason}`)}
              {check.status === "failing" ? ` ${t(isOwner ? "failing" : "failingTeam")}` : null}
            </p>
          : isOwner ? null
          : <p className="m-0 text-sm leading-relaxed text-copy">{t("verifiedTeam")}</p>}
          <Button
            type="button"
            variant="quiet"
            size="sm"
            className="not-first:ml-0"
            disabled={isPending}
            data-testid="project-repo-check"
            onClick={() => mutate()}
          >
            {isPending ? t("checking") : t("checkAgain")}
          </Button>
        </>
      }
      {errorText ?
        <p className="m-0 text-sm text-destructive" role="alert">
          {errorText}
        </p>
      : null}
    </div>
  );
}
