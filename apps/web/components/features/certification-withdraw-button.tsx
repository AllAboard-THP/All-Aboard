"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@allaboard/ui/components/button";

import { useRouter } from "@/i18n/navigation";
import { withdrawCertification } from "@/lib/certification-client";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";
import { MEMBER_SIGNING_QUERY_KEY } from "@/lib/member-signing-client";

type Props = {
  recipientId: string;
  certificationId: string;
  /** Already on-chain: withdrawing hides it here, but it stays on the chain. */
  published?: boolean;
};

/** Withdraws the viewer's own +1, after an inline confirmation. */
export function CertificationWithdrawButton({
  recipientId,
  certificationId,
  published = false,
}: Props) {
  const t = useTranslations("profile.public.certifications");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);

  const mutation = useMutation({
    mutationFn: () => withdrawCertification(recipientId, certificationId),
    onSuccess: () => {
      setConfirming(false);
      router.refresh();
      // A +1 queues a deposit to sign, a withdrawal a redeem (ADR 0011 §2).
      void queryClient.invalidateQueries({ queryKey: MEMBER_SIGNING_QUERY_KEY });
    },
  });

  const errorKey =
    mutation.error instanceof ApiRequestError ?
      mapApiError({
        status: mutation.error.status,
        body: { error: mutation.error.code },
      })
    : mutation.error ? "unknown"
    : null;

  return (
    <div className="flex flex-col items-start gap-1">
      {confirming ?
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-meta text-muted-foreground">
            {published ? t("withdrawConfirmPublished") : t("withdrawConfirm")}
          </span>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            disabled={mutation.isPending}
            data-testid="certification-withdraw-confirm"
            onClick={() => mutation.mutate()}
          >
            {t("withdrawYes")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={mutation.isPending}
            onClick={() => setConfirming(false)}
          >
            {t("cancel")}
          </Button>
        </div>
      : <Button
          type="button"
          size="xs"
          variant="quiet"
          className="-my-1.5 text-meta"
          data-testid="certification-withdraw"
          onClick={() => setConfirming(true)}
        >
          {t("withdraw")}
        </Button>
      }
      {errorKey ?
        <p className="m-0 text-meta text-destructive" role="alert">
          {tErrors(errorKey)}
        </p>
      : null}
    </div>
  );
}
