"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@allaboard/ui/components/button";
import { Label } from "@allaboard/ui/components/label";
import { NativeSelect } from "@allaboard/ui/components/native-select";

import { Link, useRouter } from "@/i18n/navigation";
import { inviteContributor } from "@/lib/project-client";
import { useTeamError } from "@/lib/use-team-error";

export type InviteCandidate = { id: string; name: string; conversationId: string };

/** Owner: invites someone they have a conversation with (projects.md, slice 9). */
export function ProjectInviteForm({
  projectId,
  candidates,
}: {
  projectId: string;
  candidates: InviteCandidate[];
}) {
  const t = useTranslations("projects.team");
  const router = useRouter();
  const [userId, setUserId] = useState("");
  const [invited, setInvited] = useState<InviteCandidate | null>(null);
  const mutation = useMutation({
    mutationFn: (candidate: InviteCandidate) => inviteContributor(projectId, candidate.id),
    onMutate: () => setInvited(null),
    onSuccess: (_, candidate) => {
      setInvited(candidate);
      setUserId("");
      router.refresh();
    },
  });
  const error = useTeamError(mutation.error);
  const picked = candidates.find((candidate) => candidate.id === userId);

  return (
    <form
      className="flex flex-col gap-3"
      data-testid="project-invite-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (picked) mutation.mutate(picked);
      }}
    >
      {candidates.length > 0 ?
        <>
          <Label htmlFor="project-invite-member">{t("pickLabel")}</Label>
          <div className="flex flex-wrap items-center gap-3">
            <NativeSelect
              id="project-invite-member"
              className="max-w-xs"
              value={picked ? userId : ""}
              onChange={(event) => setUserId(event.target.value)}
            >
              <option value="">{t("pickPlaceholder")}</option>
              {candidates.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.name}
                </option>
              ))}
            </NativeSelect>
            <Button type="submit" disabled={!picked || mutation.isPending}>
              {t("inviteCta")}
            </Button>
          </div>
        </>
      : null}
      <p className="m-0 max-w-[38rem] text-sm leading-relaxed text-muted-foreground">
        {candidates.length > 0 ? t("pickHint") : t("noCandidate")}{" "}
        <Link href="/members" className="link">
          {t("findMember")}
        </Link>
      </p>
      {invited ?
        <p
          className="m-0 flex flex-wrap gap-x-3 gap-y-1 text-sm text-foreground"
          role="status"
          data-testid="project-invite-sent"
        >
          <span>{t("sent", { name: invited.name })}</span>
          <Link href={`/messages/${invited.conversationId}`} className="link">
            {t("writeTo", { name: invited.name })}
          </Link>
        </p>
      : null}
      {error ?
        <p className="m-0 text-sm text-destructive" role="alert">
          {error}
        </p>
      : null}
    </form>
  );
}
