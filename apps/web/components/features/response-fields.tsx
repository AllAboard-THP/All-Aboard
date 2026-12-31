"use client";

import type { CreateResponseBody, Response, UpdateResponseBody } from "@allaboard/types";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";

import { Button } from "@allaboard/ui/components/button";
import { Input } from "@allaboard/ui/components/input";
import { Label } from "@allaboard/ui/components/label";
import { Textarea } from "@allaboard/ui/components/textarea";

/** A reply being written. The code fields only show, and only count, with `withCode`. */
export type ResponseDraft = {
  body: string;
  withCode: boolean;
  code: string;
  language: string;
};

export const EMPTY_RESPONSE_DRAFT: ResponseDraft = {
  body: "",
  withCode: false,
  code: "",
  language: "",
};

const DEFAULT_LANGUAGE = "plaintext";

export function responseToDraft(response: Response): ResponseDraft {
  const { body, codeSnippet, codeLanguage } = response;
  // The API keeps the language of a code that was taken off.
  if (!codeSnippet?.trim()) return { ...EMPTY_RESPONSE_DRAFT, body };
  return {
    body,
    withCode: true,
    code: codeSnippet,
    language: codeLanguage && codeLanguage !== DEFAULT_LANGUAGE ? codeLanguage : "",
  };
}

/** The code to send, without the blank lines around it. The first indentation stays. */
function draftCode(draft: ResponseDraft): string {
  return draft.withCode ? draft.code.replace(/^(?:[^\S\n]*\n)+/, "").trimEnd() : "";
}

function draftLanguage(draft: ResponseDraft): string {
  return draft.language.trim() || DEFAULT_LANGUAGE;
}

export function createResponseBody(draft: ResponseDraft): CreateResponseBody {
  const code = draftCode(draft);
  return {
    body: draft.body,
    ...(code ? { codeSnippet: code, codeLanguage: draftLanguage(draft) } : {}),
  };
}

/** The code is only sent when it changed; `null` takes it off the reply. */
export function updateResponseBody(
  response: Response,
  draft: ResponseDraft,
): UpdateResponseBody {
  const code = draftCode(draft);
  const before = draftCode(responseToDraft(response));
  if (!code) return { body: draft.body, ...(before ? { codeSnippet: null } : {}) };
  const language = draftLanguage(draft);
  if (code === before && language === (response.codeLanguage || DEFAULT_LANGUAGE)) {
    return { body: draft.body };
  }
  return { body: draft.body, codeSnippet: code, codeLanguage: language };
}

type Props = {
  /** Id of the text field; the others are built from it. */
  id: string;
  draft: ResponseDraft;
  onChange: (draft: ResponseDraft) => void;
  bodyTestId?: string;
};

/** Text of a reply and, on request, a block of code. To write a reply or to edit one. */
export function ResponseFields({ id, draft, onChange, bodyTestId }: Props) {
  const t = useTranslations("helpRequest");
  const tForm = useTranslations("helpForm");
  const codeRef = useRef<HTMLTextAreaElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  // The button that was pressed goes away: the focus moves to what replaces it.
  const toggled = useRef(false);

  useEffect(() => {
    if (!toggled.current) return;
    toggled.current = false;
    (draft.withCode ? codeRef : addRef).current?.focus();
  }, [draft.withCode]);

  function toggleCode(withCode: boolean) {
    toggled.current = true;
    onChange({ ...draft, withCode, ...(withCode ? {} : { code: "", language: "" }) });
  }

  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor={id}>{t("replyBody")}</Label>
        <Textarea
          id={id}
          value={draft.body}
          onChange={(e) => onChange({ ...draft, body: e.target.value })}
          rows={4}
          data-testid={bodyTestId}
        />
      </div>
      {draft.withCode ? (
        <div className="grid grid-cols-1 gap-4" data-testid="response-code-fields">
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor={`${id}-code`}>{tForm("codeSnippet")}</Label>
              <Button
                type="button"
                variant="quiet"
                size="sm"
                className="py-0"
                onClick={() => toggleCode(false)}
              >
                {t("removeCode")}
              </Button>
            </div>
            <Textarea
              ref={codeRef}
              id={`${id}-code`}
              value={draft.code}
              onChange={(e) => onChange({ ...draft, code: e.target.value })}
              rows={5}
              maxLength={50_000}
              spellCheck={false}
              placeholder={tForm("codeSnippetPlaceholder")}
              className="min-h-28 font-mono text-[0.84rem] text-primary md:text-[0.84rem]"
            />
          </div>
          <div className="grid gap-2 sm:max-w-60">
            <Label htmlFor={`${id}-language`}>{tForm("codeLanguage")}</Label>
            <Input
              id={`${id}-language`}
              value={draft.language}
              onChange={(e) => onChange({ ...draft, language: e.target.value })}
              maxLength={64}
              placeholder={tForm("codeLanguagePlaceholder")}
            />
          </div>
        </div>
      ) : (
        <Button
          ref={addRef}
          type="button"
          variant="quiet"
          size="sm"
          className="justify-self-start not-first:ml-0"
          onClick={() => toggleCode(true)}
        >
          {t("addCode")}
        </Button>
      )}
    </>
  );
}
