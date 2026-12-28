"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@allaboard/ui/components/button";
import { NativeCheck } from "@allaboard/ui/components/native-check";
import { SectionHeader } from "@allaboard/ui/components/page-header";

import { GithubConnectDialog } from "@/components/features/github-connect-dialog";
import {
  disconnectGithub,
  fetchGithubAccount,
  GITHUB_ACCOUNT_QUERY_KEY,
  githubResultOf,
  showGithubOnProfile,
} from "@/lib/github-link";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";

/**
 * GitHub account of the member, on `/profile` (projects.md, slice 14). It proves
 * their link with a repository. Hidden when the server has no GitHub app.
 */
export function GithubAccountCard() {
  const t = useTranslations("githubAccount");
  const tErrors = useTranslations("errors");
  const queryClient = useQueryClient();
  const result = githubResultOf(useSearchParams().get("github"));

  const { data } = useQuery({
    queryKey: GITHUB_ACCOUNT_QUERY_KEY,
    queryFn: fetchGithubAccount,
  });
  /** What was just asked: the box must not wait for the answer to move. */
  const [asked, setAsked] = useState<boolean | null>(null);
  const show = useMutation({
    mutationFn: showGithubOnProfile,
    onSuccess: (answer) => queryClient.setQueryData(GITHUB_ACCOUNT_QUERY_KEY, answer),
    onError: () => setAsked(null),
  });
  const disconnect = useMutation({
    mutationFn: disconnectGithub,
    onSuccess: () => {
      setAsked(null);
      return queryClient.invalidateQueries({ queryKey: GITHUB_ACCOUNT_QUERY_KEY });
    },
  });

  // An API one version behind, or a failure: the section would be of no use.
  if (!data || (!data.configured && !data.account)) return null;
  const { account } = data;
  const error = show.error ?? disconnect.error;
  const busy = show.isPending || disconnect.isPending;

  return (
    <section
      className="grid gap-4 border-t border-border pt-6"
      data-testid="github-account-card"
    >
      <SectionHeader title={t("title")} description={t("description")} />
      {account ?
        <>
          <p className="m-0 text-sm break-words">
            {t.rich("connected", {
              account: () => (
                <a
                  href={`https://github.com/${account.login}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="link"
                >
                  {account.login}
                </a>
              ),
            })}
          </p>
          <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm">
            <NativeCheck
              checked={asked ?? account.showOnProfile}
              disabled={busy}
              onChange={(event) => {
                setAsked(event.target.checked);
                show.mutate(event.target.checked);
              }}
            />
            <span>{t("showOnProfile")}</span>
          </label>
          <div>
            <Button
              type="button"
              variant="quietDanger"
              className="ml-0"
              disabled={busy}
              data-testid="github-disconnect"
              onClick={() => {
                if (window.confirm(t("disconnectConfirm"))) disconnect.mutate();
              }}
            >
              {t("disconnect")}
            </Button>
          </div>
        </>
      : <div>
          <GithubConnectDialog />
        </div>
      }
      {result && !(result === "linked" && !account) && !(result !== "linked" && account) ?
        <p
          className={`m-0 text-sm ${result === "linked" ? "text-primary" : "text-destructive"}`}
          role={result === "linked" ? "status" : "alert"}
        >
          {t(`result.${result}`)}
        </p>
      : null}
      {error ?
        <p className="m-0 text-sm text-destructive" role="alert">
          {error instanceof ApiRequestError ?
            tErrors(mapApiError({ status: error.status, body: { error: error.code } }))
          : tErrors("unknown")}
        </p>
      : null}
    </section>
  );
}
