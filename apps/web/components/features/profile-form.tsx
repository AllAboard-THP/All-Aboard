"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import type { AuthMeResponse, Subject, UpdateUserMeBody } from "@allaboard/types";
import { Button } from "@allaboard/ui/components/button";
import { Input } from "@allaboard/ui/components/input";
import { Label } from "@allaboard/ui/components/label";
import { NativeCheck } from "@allaboard/ui/components/native-check";
import { Textarea } from "@allaboard/ui/components/textarea";

import { GithubAccountCard } from "@/components/features/github-account-card";
import { GoogleAccountCard } from "@/components/features/google-account-card";
import { MemberAccountCard } from "@/components/features/member-account-card";
import { PasskeyManager } from "@/components/features/passkey-manager";
import { ProfileAvatarField } from "@/components/features/profile-avatar-field";
import {
  ApiRequestError,
  mapApiError,
  throwFromApiResponse,
} from "@/lib/map-api-error";
import type { AppLocale } from "@/i18n/routing";

type Props = {
  initialProfile: AuthMeResponse;
  subjects: Subject[];
  locale: AppLocale;
};

async function patchProfile(body: UpdateUserMeBody) {
  const res = await fetch("/api/users/me", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throwFromApiResponse(res.status, text);
  }
  return JSON.parse(text) as { item: AuthMeResponse };
}

export function ProfileForm({ initialProfile, subjects, locale }: Props) {
  const t = useTranslations("profile");
  const tErrors = useTranslations("errors");
  const tCommon = useTranslations("common");

  const [fullName, setFullName] = useState(initialProfile.fullName ?? "");
  const [headline, setHeadline] = useState(initialProfile.headline ?? "");
  const [bio, setBio] = useState(initialProfile.bio ?? "");
  const [educationLevel, setEducationLevel] = useState(
    initialProfile.educationLevel ?? "",
  );
  const [notifyOnComment, setNotifyOnComment] = useState(
    initialProfile.notifyOnComment ?? true,
  );
  const [notifyOnMessage, setNotifyOnMessage] = useState(
    initialProfile.notifyOnMessage ?? true,
  );
  /** Undefined for a moment when the API is older than the site: no option then. */
  const [notifyOnMission, setNotifyOnMission] = useState(initialProfile.notifyOnMission);
  const [subjectIds, setSubjectIds] = useState<string[]>(
    initialProfile.competenceSubjects?.map((s) => s.id) ?? [],
  );
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  const isMentor = initialProfile.role === "mentor";

  const mutation = useMutation({
    mutationFn: patchProfile,
    onSuccess: () => {
      setSavedMessage(t("saved"));
    },
    onError: () => {
      setSavedMessage(null);
    },
  });

  const errorMessage =
    mutation.error instanceof ApiRequestError
      ? tErrors(
          mapApiError({
            status: mutation.error.status,
            body: { error: mutation.error.code },
          }),
        )
      : null;

  function toggleSubject(subjectId: string) {
    setSubjectIds((current) =>
      current.includes(subjectId)
        ? current.filter((id) => id !== subjectId)
        : [...current, subjectId],
    );
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setSavedMessage(null);
    mutation.mutate({
      fullName: fullName.trim(),
      headline: headline.trim() || null,
      bio: bio.trim() || null,
      educationLevel: educationLevel.trim() || null,
      notifyOnComment,
      notifyOnMessage,
      ...(notifyOnMission === undefined ? {} : { notifyOnMission }),
      ...(isMentor ? { subjectIds } : {}),
    });
  }

  return (
    <div className="grid gap-6">
      <ProfileAvatarField
        name={
          initialProfile.fullName?.trim() ||
          initialProfile.displayName?.trim() ||
          initialProfile.userId
        }
        initialUrl={initialProfile.avatarUrl}
      />
      <form
        className="grid gap-5"
        onSubmit={submit}
        data-testid="profile-form"
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="profile-full-name">{t("fullName")}</Label>
            <Input
              id="profile-full-name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              autoComplete="name"
              required
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="profile-education">{t("educationLevel")}</Label>
            <Input
              id="profile-education"
              value={educationLevel}
              onChange={(e) => setEducationLevel(e.target.value)}
            />
          </div>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="profile-headline">{t("headline")}</Label>
          <Input
            id="profile-headline"
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
          />
        </div>

        <div className="grid gap-2">
          <Label htmlFor="profile-bio">{t("bio")}</Label>
          <Textarea
            id="profile-bio"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            rows={4}
          />
        </div>

        {isMentor && subjects.length > 0 ? (
          <fieldset className="m-0 grid gap-3 border-0 p-0">
            <legend className="mb-3 p-0 text-sm font-[600]">{t("competences")}</legend>
            <p className="m-0 text-meta text-muted-foreground">
              {t("competencesHint")}
            </p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {subjects.map((subject) => {
                const checked = subjectIds.includes(subject.id);
                return (
                  <label
                    key={subject.id}
                    className="flex cursor-pointer items-center gap-2.5 rounded-md border border-border px-3 py-2 text-sm text-copy transition-colors duration-300 hover:border-arrival-line has-checked:border-arrival-line has-checked:bg-accent has-checked:text-accent-foreground"
                  >
                    <NativeCheck
                      checked={checked}
                      onChange={() => toggleSubject(subject.id)}
                    />
                    <span>{subject.name}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        ) : null}

        <fieldset className="m-0 grid gap-3 border-0 p-0">
          <legend className="mb-3 p-0 text-sm font-[600]">{t("notifications")}</legend>
          <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm">
            <NativeCheck
              checked={notifyOnMessage}
              onChange={(e) => setNotifyOnMessage(e.target.checked)}
            />
            <span>{t("notifyOnMessage")}</span>
          </label>
          <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm">
            <NativeCheck
              checked={notifyOnComment}
              onChange={(e) => setNotifyOnComment(e.target.checked)}
            />
            <span>{t("notifyOnComment")}</span>
          </label>
        </fieldset>

        {notifyOnMission === undefined ? null : (
          <fieldset className="m-0 grid gap-3 border-0 p-0">
            <legend className="mb-3 p-0 text-sm font-[600]">{t("pushNotifications")}</legend>
            <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm">
              <NativeCheck
                checked={notifyOnMission}
                aria-describedby="notify-on-mission-hint"
                onChange={(e) => setNotifyOnMission(e.target.checked)}
              />
              <span>{t("notifyOnMission")}</span>
            </label>
            <p id="notify-on-mission-hint" className="m-0 text-sm text-muted-foreground">
              {t("notifyOnMissionHint")}
            </p>
          </fieldset>
        )}

        {errorMessage ? (
          <p className="m-0 text-sm text-destructive" role="alert">
            {errorMessage}
          </p>
        ) : null}
        {savedMessage ? (
          <p className="m-0 text-sm text-primary" role="status">
            {savedMessage}
          </p>
        ) : null}

        <Button
          type="submit"
          className="justify-self-start"
          disabled={mutation.isPending || !fullName.trim()}
        >
          {mutation.isPending ? tCommon("updating") : t("save")}
        </Button>
      </form>

      <PasskeyManager locale={locale} />
      <GoogleAccountCard />
      <MemberAccountCard />
      <GithubAccountCard />
    </div>
  );
}
