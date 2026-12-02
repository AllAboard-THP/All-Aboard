"use client";

import type { MemberAccountSummary } from "@allaboard/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Button } from "@allaboard/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@allaboard/ui/components/card";

import { MemberDevicesList } from "@/components/features/member-devices-list";
import { MemberSigningPrompt } from "@/components/features/member-signing-prompt";
import { accountExplorerUrl, txExplorerUrl } from "@/lib/intuition-proof";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";
import {
  fetchMemberAccount,
  MEMBER_ACCOUNT_QUERY_KEY,
  shortAddress,
} from "@/lib/member-account-client";
import { addPasskeyToAccount } from "@/lib/passkey-auth";

function AccountAddress({ account }: { account: MemberAccountSummary }) {
  const url = accountExplorerUrl(account.address);
  const label = <span className="font-mono">{shortAddress(account.address)}</span>;
  return url ?
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="text-primary underline-offset-4 hover:underline"
        title={account.address}
      >
        {label}
      </a>
    : label;
}

/**
 * The member's Intuition account (ADR 0011): the address their passkey signs
 * with, and its link to the profile. No balance: it is never shown as money.
 */
export function MemberAccountCard() {
  const t = useTranslations("profile.memberAccount");
  const tErrors = useTranslations("errors");
  const tCommon = useTranslations("common");
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: MEMBER_ACCOUNT_QUERY_KEY,
    queryFn: fetchMemberAccount,
  });

  const addPasskey = useMutation({
    mutationFn: addPasskeyToAccount,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: MEMBER_ACCOUNT_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: ["passkey-credentials"] }),
      ]);
    },
  });

  const addError =
    addPasskey.error instanceof ApiRequestError ?
      tErrors(mapApiError({ status: addPasskey.error.status, body: { error: addPasskey.error.code } }))
    : addPasskey.error instanceof Error && addPasskey.error.name !== "NotAllowedError" ?
      t("webauthnFailed")
    : null;

  const data = query.data;
  const linkUrl = data?.status === "ready" ? txExplorerUrl(data.account.linkTxHash) : null;

  return (
    <Card data-testid="member-account-card">
      <CardHeader>
        <CardTitle className="text-lg">{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {query.isError ?
          <p className="m-0 text-sm text-destructive" role="alert">
            {t("loadError")}
          </p>
        : null}

        {data?.status === "needs_passkey" ?
          <div className="grid gap-3" data-testid="member-account-needs-passkey">
            <p className="m-0 text-sm text-muted-foreground">{t("needsPasskey")}</p>
            {addError ?
              <p className="m-0 text-sm text-destructive" role="alert">
                {addError}
              </p>
            : null}
            <Button
              type="button"
              variant="outline"
              disabled={addPasskey.isPending}
              onClick={() => addPasskey.mutate()}
              data-testid="member-account-add-passkey"
            >
              {addPasskey.isPending ? tCommon("sending") : t("addPasskey")}
            </Button>
          </div>
        : null}

        {data?.status === "ready" ?
          <div className="grid gap-1 text-sm" data-testid="member-account-ready">
            <p className="m-0">
              {t("address")} <AccountAddress account={data.account} />
            </p>
            <p className="m-0 text-muted-foreground" data-testid="member-account-link">
              {data.account.linkedAt ?
                linkUrl ?
                  <a
                    href={linkUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary underline-offset-4 hover:underline"
                  >
                    {t("linked")}
                  </a>
                : t("linked")
              : t("linkPending")}
              {" · "}
              {data.account.deployedAt ? t("deployed") : t("notDeployed")}
            </p>
          </div>
        : null}

        {data?.status === "ready" ?
          <>
            <MemberSigningPrompt />
            <MemberDevicesList />
          </>
        : null}

        {data && data.previousAccounts.length > 0 ?
          <div className="grid gap-1 text-sm text-muted-foreground" data-testid="member-account-previous">
            <p className="m-0">{t("previous", { count: data.previousAccounts.length })}</p>
            <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0">
              {data.previousAccounts.map((account) => (
                <li key={account.address}>
                  <AccountAddress account={account} />
                </li>
              ))}
            </ul>
          </div>
        : null}
      </CardContent>
    </Card>
  );
}
