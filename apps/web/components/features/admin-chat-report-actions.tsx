"use client";

import type { ChatReportStatus, UpdateAdminChatReportBody } from "@allaboard/types";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";
import { Button } from "@allaboard/ui/components/button";

import { useRouter } from "@/i18n/navigation";
import { updateAdminChatReport } from "@/lib/chat-safety-client";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";

type Props = {
  reportId: string;
  status: ChatReportStatus;
  /** The reported message still exists and can be deleted. */
  canDeleteMessage: boolean;
};

/** #241 — resolve (optionally deleting the message), dismiss or reopen a report. */
export function AdminChatReportActions({ reportId, status, canDeleteMessage }: Props) {
  const router = useRouter();
  const t = useTranslations("admin.chatReports");
  const tErrors = useTranslations("errors");
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (body: UpdateAdminChatReportBody) => updateAdminChatReport(reportId, body),
    onSuccess: () => {
      setErrorKey(null);
      router.refresh();
    },
    onError: (err: unknown) => {
      setErrorKey(
        err instanceof ApiRequestError
          ? mapApiError({ status: err.status, body: { error: err.code } })
          : "unknown",
      );
    },
  });

  const pending = mutation.isPending;

  return (
    <div className="flex flex-col gap-3">
      {errorKey ? (
        <Alert variant="destructive" data-testid="admin-chat-report-error">
          <AlertTitle>{t("actionErrorTitle")}</AlertTitle>
          <AlertDescription>{tErrors(errorKey)}</AlertDescription>
        </Alert>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {status === "open" ? (
          <>
            <Button
              type="button"
              size="sm"
              variant="soft"
              disabled={pending}
              data-testid={`admin-chat-report-resolve-${reportId}`}
              onClick={() => mutation.mutate({ status: "resolved" })}
            >
              {t("resolve")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="quiet"
              disabled={pending}
              data-testid={`admin-chat-report-dismiss-${reportId}`}
              onClick={() => mutation.mutate({ status: "dismissed" })}
            >
              {t("dismiss")}
            </Button>
            {canDeleteMessage ? (
              <Button
                type="button"
                size="sm"
                variant="quietDanger"
                disabled={pending}
                data-testid={`admin-chat-report-delete-${reportId}`}
                onClick={() => {
                  if (!window.confirm(t("deleteConfirm"))) return;
                  mutation.mutate({ status: "resolved", deleteMessage: true });
                }}
              >
                {t("resolveAndDelete")}
              </Button>
            ) : null}
          </>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            data-testid={`admin-chat-report-reopen-${reportId}`}
            onClick={() => mutation.mutate({ status: "open" })}
          >
            {t("reopen")}
          </Button>
        )}
      </div>
    </div>
  );
}
