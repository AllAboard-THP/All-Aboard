"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import type { ContactPolicy } from "@allaboard/types";
import { Button } from "@allaboard/ui/components/button";
import { NativeCheck } from "@allaboard/ui/components/native-check";

import { patchUserProfile } from "@/lib/patch-user-profile";

const POLICIES = ["everyone", "shared_context", "nobody"] as const satisfies readonly ContactPolicy[];

/** Who can contact the member first (connections.md, slice 2). */
export function ContactPolicyForm({ initialPolicy }: { initialPolicy: ContactPolicy }) {
  const t = useTranslations("profile.privacy");
  const tErrors = useTranslations("errors");
  const [policy, setPolicy] = useState<ContactPolicy>(initialPolicy);
  const [savedPolicy, setSavedPolicy] = useState<ContactPolicy>(initialPolicy);
  const mutation = useMutation({
    mutationFn: async (contactPolicy: ContactPolicy) => {
      const result = await patchUserProfile({ contactPolicy });
      if (!result.ok) throw new Error(result.code);
      return contactPolicy;
    },
    onSuccess: setSavedPolicy,
  });

  return (
    <form
      className="grid gap-4"
      data-testid="contact-policy-form"
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate(policy);
      }}
    >
      <fieldset className="m-0 grid gap-3 border-0 p-0" aria-describedby="contact-policy-hint">
        <legend className="mb-3 p-0 text-sm font-[600]">{t("legend")}</legend>
        {POLICIES.map((value) => (
          <label key={value} className="flex w-fit cursor-pointer items-start gap-2.5 text-sm">
            <NativeCheck
              type="radio"
              name="contact-policy"
              value={value}
              checked={policy === value}
              className="mt-0.5"
              data-testid={`contact-policy-${value}`}
              onChange={() => {
                setPolicy(value);
                mutation.reset();
              }}
            />
            <span>
              {t(value)}
              {value === "shared_context" ?
                <span className="block text-muted-foreground">{t("shared_contextHint")}</span>
              : null}
            </span>
          </label>
        ))}
        <p id="contact-policy-hint" className="m-0 max-w-[38rem] text-sm text-muted-foreground">
          {t("hint")}
        </p>
      </fieldset>
      {mutation.isError ?
        <p className="m-0 text-sm text-destructive" role="alert">
          {tErrors("unknown")}
        </p>
      : null}
      {mutation.isSuccess ?
        <p className="m-0 text-sm text-primary" role="status">
          {t("saved")}
        </p>
      : null}
      <Button
        type="submit"
        className="justify-self-start"
        disabled={mutation.isPending || policy === savedPolicy}
      >
        {t("save")}
      </Button>
    </form>
  );
}
