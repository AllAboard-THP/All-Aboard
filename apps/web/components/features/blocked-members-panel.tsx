"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import type { BlockedMember } from "@allaboard/types";
import { Avatar, AvatarFallback, AvatarImage } from "@allaboard/ui/components/avatar";
import { Button } from "@allaboard/ui/components/button";
import { Panel } from "@allaboard/ui/components/panel";
import { Rows } from "@allaboard/ui/components/rows";

import { initialsOf } from "@/components/features/profile-avatar";
import { Link, useRouter } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { unblockChatUser } from "@/lib/chat-safety-client";
import { formatDate } from "@/lib/format-datetime";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";

/** The members the viewer blocked, on `/profile` (connections.md, slice 2). */
export function BlockedMembersPanel({
  members,
  locale,
}: {
  members: BlockedMember[];
  locale: AppLocale;
}) {
  const t = useTranslations("profile.privacy");
  return (
    <Panel
      id="blocked-members"
      data-testid="blocked-members"
      title={t("blocksTitle")}
      description={t("blocksDescription")}
      empty={members.length === 0 ? t("blocksEmpty") : undefined}
    >
      <Rows bare>
        {members.map((member) => (
          <li key={member.id}>
            <BlockedMemberRow member={member} locale={locale} />
          </li>
        ))}
      </Rows>
    </Panel>
  );
}

function BlockedMemberRow({ member, locale }: { member: BlockedMember; locale: AppLocale }) {
  const t = useTranslations("profile.privacy");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const unblock = useMutation({
    mutationFn: () => unblockChatUser(member.id),
    onSuccess: () => router.refresh(),
    onError: (error) =>
      toast.error(
        tErrors(
          error instanceof ApiRequestError ?
            mapApiError({ status: error.status, body: { error: error.code } })
          : "unknown",
        ),
      ),
  });

  return (
    <div className="flex items-center gap-3.5 px-(--gutter) py-4" data-testid="blocked-member">
      <Avatar className="size-10">
        {member.avatarUrl ? <AvatarImage src={member.avatarUrl} alt="" /> : null}
        <AvatarFallback>{initialsOf(member.displayName)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <Link
          href={`/users/${member.id}`}
          className="block truncate font-[500] text-foreground transition-colors duration-300 hover:text-primary"
        >
          {member.displayName}
        </Link>
        <p className="m-0 text-meta text-muted-foreground">
          {t("blockedSince", { date: formatDate(member.blockedAt, locale) })}
        </p>
      </div>
      <Button
        variant="outline"
        size="sm"
        aria-label={t("unblockAria", { name: member.displayName })}
        // Stays off until the refreshed list drops the row.
        disabled={unblock.isPending || unblock.isSuccess}
        onClick={() => unblock.mutate()}
      >
        {t("unblock")}
      </Button>
    </div>
  );
}
