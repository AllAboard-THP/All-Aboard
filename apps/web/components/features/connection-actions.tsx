"use client";

import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Button } from "@allaboard/ui/components/button";

import { answerConnection, endConnection } from "@/lib/connection-client";
import { useConnectionChange } from "@/lib/use-connection-change";

type Member = { id: string; name: string };

/** For who received the request. An ignored one can still be accepted. */
export function ConnectionAnswer({ member, ignored = false }: { member: Member; ignored?: boolean }) {
  const t = useTranslations("crew");
  const { name } = member;
  const { run, pending } = useConnectionChange(
    (status: "accepted" | "ignored") => answerConnection(member.id, status),
    (status) => {
      if (status === "accepted") toast.success(t("nowConnected", { name }));
    },
  );
  return (
    <>
      <Button
        size="sm"
        disabled={pending}
        aria-label={t("acceptAria", { name })}
        onClick={() => run("accepted")}
        data-testid="connection-accept"
      >
        {t("accept")}
      </Button>
      {ignored ? null : (
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          aria-label={t("ignoreAria", { name })}
          onClick={() => run("ignored")}
          data-testid="connection-ignore"
        >
          {t("ignore")}
        </Button>
      )}
    </>
  );
}

/** For who sent the request. The same person cannot be asked again for 30 days. */
export function ConnectionCancel({ member }: { member: Member }) {
  const t = useTranslations("crew");
  const { name } = member;
  const { run, pending } = useConnectionChange(() => endConnection(member.id));
  return (
    <Button
      size="sm"
      variant="quiet"
      disabled={pending}
      aria-label={t("cancelAria", { name })}
      onClick={() => {
        if (window.confirm(t("cancelConfirm", { name }))) run(undefined);
      }}
      data-testid="connection-cancel"
    >
      {t("cancel")}
    </Button>
  );
}

export function useConnectionRemoval(member: Member) {
  const t = useTranslations("crew");
  const { run, pending } = useConnectionChange(() => endConnection(member.id));
  return {
    pending,
    remove: () => {
      if (window.confirm(t("removeConfirm", { name: member.name }))) run(undefined);
    },
  };
}

export function ConnectionRemove({ member }: { member: Member }) {
  const t = useTranslations("crew");
  const { remove, pending } = useConnectionRemoval(member);
  return (
    <Button
      size="sm"
      variant="quietDanger"
      disabled={pending}
      aria-label={t("removeAria", { name: member.name })}
      onClick={remove}
      data-testid="connection-remove"
    >
      {t("removeShort")}
    </Button>
  );
}
