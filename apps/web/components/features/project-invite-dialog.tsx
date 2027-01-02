"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@allaboard/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@allaboard/ui/components/dialog";
import { Label } from "@allaboard/ui/components/label";
import { NativeSelect } from "@allaboard/ui/components/native-select";

import { StartConversationButton } from "@/components/features/start-conversation-button";
import { inviteContributor } from "@/lib/project-client";
import { useTeamError } from "@/lib/use-team-error";

type Props = {
  member: { id: string; name: string };
  /** The viewer's own projects this member is not on yet. */
  projects: { id: string; title: string }[];
  /** False when the member does not take a first message from the viewer. */
  canWrite?: boolean;
};

/** On a profile: invites the member to one of the viewer's projects (projects.md, slice 9). */
export function ProjectInviteDialog({ member, projects, canWrite = true }: Props) {
  const t = useTranslations("projects.team");
  const [open, setOpen] = useState(false);
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const mutation = useMutation({ mutationFn: () => inviteContributor(projectId, member.id) });
  const error = useTeamError(mutation.error);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) mutation.reset();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" data-testid="project-invite-open">
          {t("inviteToProject")}
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false} data-testid="project-invite-dialog">
        <DialogHeader className="text-left">
          <DialogTitle>
            {mutation.isSuccess ? t("sent", { name: member.name }) : t("dialogTitle", { name: member.name })}
          </DialogTitle>
          <DialogDescription>
            {mutation.isSuccess ? t("sentNote") : t("dialogDescription", { name: member.name })}
          </DialogDescription>
        </DialogHeader>
        {mutation.isSuccess ?
          <div className="flex flex-wrap items-center gap-2">
            {canWrite ?
              <StartConversationButton recipientId={member.id} recipientName={member.name} />
            : null}
            <Button variant="quiet" onClick={() => setOpen(false)}>
              {t("close")}
            </Button>
          </div>
        : <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (projectId) mutation.mutate();
            }}
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor="project-invite-project">{t("projectLabel")}</Label>
              <NativeSelect
                id="project-invite-project"
                value={projectId}
                onChange={(event) => {
                  setProjectId(event.target.value);
                  mutation.reset();
                }}
              >
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.title}
                  </option>
                ))}
              </NativeSelect>
            </div>
            {error ?
              <p className="m-0 text-sm text-destructive" role="alert">
                {error}
              </p>
            : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" disabled={mutation.isPending}>
                {t("inviteCta")}
              </Button>
              <Button type="button" variant="quiet" onClick={() => setOpen(false)}>
                {t("cancel")}
              </Button>
            </div>
          </form>
        }
      </DialogContent>
    </Dialog>
  );
}
