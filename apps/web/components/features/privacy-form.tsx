"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";

import type { ConnectionsVisibility, ContactPolicy } from "@allaboard/types";
import { Button } from "@allaboard/ui/components/button";
import { NativeCheck } from "@allaboard/ui/components/native-check";

import { useRouter } from "@/i18n/navigation";
import { patchUserProfile } from "@/lib/patch-user-profile";

const POLICIES = ["everyone", "shared_context", "nobody"] as const satisfies readonly ContactPolicy[];
const VISIBILITIES = ["only_me", "connections"] as const satisfies readonly ConnectionsVisibility[];

type Choices = {
  contactPolicy: ContactPolicy;
  /** Missing for a moment when the API is older than the site: not shown, not sent. */
  connectionsVisibility?: ConnectionsVisibility;
  /** Null: never asked, and not found. Sent only once the member chose. */
  searchable?: boolean | null;
};

/** One question with a few answers, and what they mean. */
function Choice<T extends string>({
  name,
  legend,
  hint,
  options,
  value,
  onChange,
}: {
  /** Also the prefix of the test ids. */
  name: string;
  legend: string;
  hint: string;
  options: { value: T; label: string; detail?: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="m-0 grid gap-3 border-0 p-0" aria-describedby={`${name}-hint`}>
      <legend className="mb-3 p-0 text-sm font-[600]">{legend}</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className="flex w-fit cursor-pointer items-start gap-2.5 text-sm"
        >
          <NativeCheck
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            className="mt-0.5"
            data-testid={`${name}-${option.value}`}
            onChange={() => onChange(option.value)}
          />
          <span>
            {option.label}
            {option.detail ?
              <span className="block text-muted-foreground">{option.detail}</span>
            : null}
          </span>
        </label>
      ))}
      <p id={`${name}-hint`} className="m-0 max-w-[38rem] text-sm text-muted-foreground">
        {hint}
      </p>
    </fieldset>
  );
}

/**
 * Who can contact the member first, who sees their crew (connections.md, slices 2
 * and 4), and whether others find them by name (member-search.md).
 */
export function PrivacyForm({ initial }: { initial: Choices }) {
  const t = useTranslations("profile.privacy");
  const tErrors = useTranslations("errors");
  const [choices, setChoices] = useState<Choices>(initial);
  const [saved, setSaved] = useState<Choices>(initial);
  const router = useRouter();
  const mutation = useMutation({
    mutationFn: async (next: Choices) => {
      const result = await patchUserProfile({ ...next, searchable: next.searchable ?? undefined });
      if (!result.ok) throw new Error(result.code);
      return next;
    },
    onSuccess: (next) => {
      setSaved(next);
      // Answered here: the question above the page goes away.
      if (saved.searchable === null && next.searchable !== null) router.refresh();
    },
  });

  // Answered above the page while the form is open.
  const { searchable } = initial;
  useEffect(() => {
    setChoices((current) => ({ ...current, searchable }));
    setSaved((current) => ({ ...current, searchable }));
  }, [searchable]);

  function choose(change: Partial<Choices>) {
    setChoices((current) => ({ ...current, ...change }));
    mutation.reset();
  }

  const changed =
    choices.contactPolicy !== saved.contactPolicy ||
    choices.connectionsVisibility !== saved.connectionsVisibility ||
    choices.searchable !== saved.searchable;

  return (
    <form
      className="grid gap-6"
      data-testid="privacy-form"
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate(choices);
      }}
    >
      <Choice
        name="contact-policy"
        legend={t("legend")}
        hint={t("hint")}
        options={POLICIES.map((value) => ({
          value,
          label: t(value),
          detail: value === "shared_context" ? t("shared_contextHint") : undefined,
        }))}
        value={choices.contactPolicy}
        onChange={(contactPolicy) => choose({ contactPolicy })}
      />
      {choices.connectionsVisibility ?
        <Choice
          name="crew-visibility"
          legend={t("crewLegend")}
          hint={t("crewHint")}
          options={VISIBILITIES.map((value) => ({ value, label: t(value) }))}
          value={choices.connectionsVisibility}
          onChange={(connectionsVisibility) => choose({ connectionsVisibility })}
        />
      : null}
      {choices.searchable !== undefined ?
        <fieldset className="m-0 grid gap-3 border-0 p-0" aria-describedby="searchable-hint">
          <legend className="mb-3 p-0 text-sm font-[600]">{t("searchLegend")}</legend>
          <label className="flex w-fit cursor-pointer items-start gap-2.5 text-sm">
            <NativeCheck
              checked={choices.searchable === true}
              className="mt-0.5"
              data-testid="searchable"
              onChange={(event) => choose({ searchable: event.target.checked })}
            />
            <span>{t("searchable")}</span>
          </label>
          <p id="searchable-hint" className="m-0 max-w-[38rem] text-sm text-muted-foreground">
            {t("searchHint")}
          </p>
        </fieldset>
      : null}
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
        disabled={mutation.isPending || !changed}
      >
        {t("save")}
      </Button>
    </form>
  );
}
