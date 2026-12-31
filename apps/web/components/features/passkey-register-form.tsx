"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@allaboard/ui/components/button";
import { Input } from "@allaboard/ui/components/input";
import { Label } from "@allaboard/ui/components/label";
import { NativeCheck } from "@allaboard/ui/components/native-check";
import { LegalCguButton } from "@allaboard/ui/components/legal-cgu-button";
import { AuthSwitch } from "@allaboard/ui/patterns/auth-layout";
import { Link, useRouter } from "@/i18n/navigation";
import {
  ApiRequestError,
  mapApiError,
} from "@/lib/map-api-error";
import { registerPasskey } from "@/lib/passkey-auth";

type Props = {
  returnTo?: string;
  /** Opens the CGU; when set, a link is shown under the acceptance checkbox. */
  onCguClick?: () => void;
};

export function PasskeyRegisterForm({ returnTo = "/", onCguClick }: Props) {
  const router = useRouter();
  const t = useTranslations("auth");
  const tErrors = useTranslations("errors");
  const tCommon = useTranslations("common");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [acceptCgu, setAcceptCgu] = useState(false);

  const mutation = useMutation({
    mutationFn: () =>
      registerPasskey({
        fullName: fullName.trim(),
        ...(email.trim() ? { email: email.trim() } : {}),
        acceptCgu: true,
        // Said above the button.
        searchable: true,
      }),
    onSuccess: async () => {
      router.push(returnTo);
      router.refresh();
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
      : mutation.error instanceof Error &&
          mutation.error.name !== "NotAllowedError"
        ? t("webauthnFailed")
        : null;

  const canSubmit = fullName.trim().length > 0 && acceptCgu;

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (canSubmit) mutation.mutate();
      }}
      data-testid="passkey-register-form"
    >
      <div className="grid gap-2">
        <Label htmlFor="register-full-name">{t("fullName")}</Label>
        <Input
          id="register-full-name"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          autoComplete="name"
          required
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="register-email">{t("emailOptional")}</Label>
        <Input
          id="register-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
        />
      </div>
      <label className="flex w-fit cursor-pointer items-start gap-2.5 text-sm text-foreground">
        <NativeCheck
          checked={acceptCgu}
          onChange={(e) => setAcceptCgu(e.target.checked)}
          data-testid="register-accept-cgu"
          aria-label={t("acceptCgu")}
          className="mt-px"
        />
        <span>
          {onCguClick
            ? t.rich("acceptCguLinked", {
                cgu: (chunks) => (
                  <LegalCguButton
                    label={String(chunks)}
                    ariaLabel={t("readCgu")}
                    onClick={onCguClick}
                  />
                ),
              })
            : t("acceptCgu")}
        </span>
      </label>
      <p className="m-0 text-sm leading-relaxed text-muted-foreground" data-testid="register-search-notice">
        {t("searchNotice")}
      </p>
      {errorMessage ? (
        <p className="m-0 text-sm text-destructive" role="alert">
          {errorMessage}
        </p>
      ) : null}
      <Button
        type="submit"
        size="cta"
        disabled={mutation.isPending || !canSubmit}
        className="my-1.5 w-full"
      >
        {mutation.isPending ? tCommon("sending") : t("registerSubmit")}
      </Button>
      <AuthSwitch>
        {t("hasAccount")}{" "}
        <Link
          href={`/login${returnTo !== "/" ? `?returnTo=${encodeURIComponent(returnTo)}` : ""}`}
          className="link"
        >
          {t("loginLink")}
        </Link>
      </AuthSwitch>
    </form>
  );
}
