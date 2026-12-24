"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { ProfileAvatarUploadField } from "@allaboard/ui/patterns/profile-avatar-upload";

import { initialsOf } from "@/components/features/profile-avatar";
import { useRouter } from "@/i18n/navigation";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";
import { deleteAvatar, uploadAvatar } from "@/lib/upload-avatar";

type Props = {
  name: string;
  initialUrl?: string;
};

/** Photo of the member. Saved at once, apart from the form below it. */
export function ProfileAvatarField({ name, initialUrl }: Props) {
  const t = useTranslations("profile.avatar");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const [avatarUrl, setAvatarUrl] = useState(initialUrl);

  const change = useMutation({
    /** A photo replaces the current one; null removes it. */
    mutationFn: async (photo: Blob | null) => {
      if (photo) return uploadAvatar(photo);
      await deleteAvatar();
      return undefined;
    },
    onSuccess: (url) => {
      setAvatarUrl(url);
      // The page header and the account menu show the photo too.
      router.refresh();
    },
  });

  const errorKey =
    change.error instanceof ApiRequestError
      ? mapApiError({
          status: change.error.status,
          body: { error: change.error.code },
        })
      : "unknown";

  return (
    <div
      role="group"
      aria-labelledby="profile-avatar-title"
      className="grid gap-2"
      data-testid="profile-avatar-field"
    >
      <p
        id="profile-avatar-title"
        className="m-0 text-sm leading-none font-[600]"
      >
        {t("title")}
      </p>
      <ProfileAvatarUploadField
        labels={{
          hint: t("hint"),
          chooseLabel: t("choose"),
          changeLabel: t("change"),
          removeLabel: t("remove"),
          cropTitle: t("cropTitle"),
          cropConfirm: t("cropConfirm"),
          cropCancel: t("cropCancel"),
          uploadingLabel: t("uploading"),
          fileTooLargeError: t("fileTooLarge"),
          invalidTypeError: tErrors("invalidImage"),
        }}
        avatarUrl={avatarUrl}
        initials={initialsOf(name)}
        displayName={name}
        uploading={change.isPending && change.variables !== null}
        disabled={change.isPending}
        // Failures show below: the control would call them a wrong file type.
        onUpload={async (photo) => {
          await change.mutateAsync(photo).catch(() => undefined);
        }}
        onRemove={() => change.mutate(null)}
      />
      {change.isError ? (
        <p className="m-0 text-sm text-destructive" role="alert">
          {tErrors(errorKey)}
        </p>
      ) : null}
      {change.isSuccess ? (
        <p className="m-0 text-sm text-primary" role="status">
          {change.data ? t("saved") : t("removed")}
        </p>
      ) : null}
    </div>
  );
}
