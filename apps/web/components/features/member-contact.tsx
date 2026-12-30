"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import type { UserContactResponse } from "@allaboard/types";
import { Button } from "@allaboard/ui/components/button";
import {
  ChatConversationMenu,
  ChatReportDialog,
  type ChatReportSubmission,
} from "@allaboard/ui/patterns/chat-safety";

import { useRouter } from "@/i18n/navigation";
import { blockChatUser, reportInConversation, unblockChatUser } from "@/lib/chat-safety-client";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";
import { useSafetyLabels } from "@/lib/use-safety-labels";

type Props = {
  member: { id: string; name: string };
  contact: UserContactResponse;
};

function useErrorText() {
  const tErrors = useTranslations("errors");
  return (error: unknown) =>
    tErrors(
      error instanceof ApiRequestError ?
        mapApiError({ status: error.status, body: { error: error.code } })
      : "unknown",
    );
}

function useUnblock(memberId: string) {
  const router = useRouter();
  const errorText = useErrorText();
  return useMutation({
    mutationFn: () => unblockChatUser(memberId),
    onSuccess: () => router.refresh(),
    onError: (error) => toast.error(errorText(error)),
  });
}

/** On a profile, beside "Write to": block, and report once the member wrote (connections.md, slice 2). */
export function MemberMenu({ member, contact }: Props) {
  const t = useTranslations("profile.public.contact");
  const labels = useSafetyLabels(member.name);
  const router = useRouter();
  const errorText = useErrorText();
  const [reporting, setReporting] = useState(false);
  const { reportConversationId } = contact;

  const block = useMutation({
    mutationFn: () => blockChatUser(member.id),
    onSuccess: () => router.refresh(),
    onError: (error) => toast.error(errorText(error)),
  });
  const unblock = useUnblock(member.id);
  const report = useMutation({
    mutationFn: ({ reason, details, block: alsoBlock }: ChatReportSubmission) =>
      reportInConversation(reportConversationId!, {
        reason,
        ...(details ? { details } : {}),
        ...(alsoBlock ? { block: true } : {}),
      }),
    onSuccess: ({ blocked }) => {
      setReporting(false);
      toast.success(labels.reportSent);
      if (blocked) router.refresh();
    },
  });

  return (
    <>
      <ChatConversationMenu
        prominent
        labels={{ ...labels, conversationActions: t("menu") }}
        blockedByMe={contact.blockedByMe}
        onReport={
          reportConversationId ?
            () => {
              report.reset();
              setReporting(true);
            }
          : undefined
        }
        onBlock={() => {
          if (window.confirm(t("blockConfirm", { name: member.name }))) block.mutate();
        }}
        onUnblock={() => unblock.mutate()}
      />
      <ChatReportDialog
        open={reporting}
        onOpenChange={setReporting}
        target="person"
        onSubmit={(submission) => report.mutate(submission)}
        labels={labels}
        pending={report.isPending}
        error={report.error ? errorText(report.error) : null}
        alreadyBlocked={contact.blockedByMe}
      />
    </>
  );
}

/** Why there is no "Write to" button. The blocked person is not told about the block. */
export function MemberContactNotice({ member, contact }: Props) {
  const t = useTranslations("profile.public.contact");
  const tMessages = useTranslations("messages");
  const unblock = useUnblock(member.id);
  if (!contact.contactBlocker) return null;
  const { name } = member;

  return (
    <div
      className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-copy"
      data-testid="member-contact-notice"
    >
      <p className="m-0">
        {contact.blockedByMe ? t("blockedByMe", { name })
        : contact.contactBlocker === "blocked" ? t("blocked", { name })
        : tMessages("contactRefused", { name })}
      </p>
      {contact.blockedByMe ?
        <Button
          variant="outline"
          size="sm"
          disabled={unblock.isPending}
          onClick={() => unblock.mutate()}
          data-testid="member-unblock"
        >
          {t("unblock")}
        </Button>
      : null}
    </div>
  );
}
