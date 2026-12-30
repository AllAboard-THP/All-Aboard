"use client";

import type {
  CertificationEligibilityResponse,
  Response as HelpResponse,
  Skill,
  SkillsResponse,
} from "@allaboard/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";

import { Button } from "@allaboard/ui/components/button";

import { authorDisplayLabel } from "@/components/features/author-profile-link";
import { MemberSigningPrompt } from "@/components/features/member-signing-prompt";
import { SkillCertificationForm } from "@/components/features/skill-certification-form";
import { useRouter } from "@/i18n/navigation";
import { clearHelpfulResponse, setHelpfulResponse } from "@/lib/help-request-client";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";

/**
 * For the author of the request, under a reply of someone else: say that it
 * helped, or take that back (help-requests.md). It resolves the request.
 */
export function HelpfulReplyButton({
  requestId,
  response,
  chosen,
  onChosen,
}: {
  requestId: string;
  response: HelpResponse;
  /** Another reply is already chosen: this button steps back. */
  chosen: boolean;
  /** Runs before the list changes order. */
  onChosen: () => void;
}) {
  const t = useTranslations("helpRequest");
  const tErrors = useTranslations("errors");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const queryClient = useQueryClient();
  const helpful = Boolean(response.helpful);

  const mutation = useMutation({
    mutationFn: () =>
      helpful ? clearHelpfulResponse(requestId) : setHelpfulResponse(requestId, response.id),
    onSuccess: async () => {
      if (!helpful) onChosen();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["help-request", requestId] }),
        queryClient.invalidateQueries({ queryKey: ["feed"] }),
      ]);
      // The state in the title and the summary come from the server.
      router.refresh();
    },
  });

  const label = helpful ? t("helpfulRemove") : t("helpfulChoose");
  return (
    <>
      <Button
        type="button"
        variant={helpful || chosen ? "quiet" : "soft"}
        size="sm"
        className="not-first:ml-0"
        disabled={mutation.isPending}
        aria-label={`${label} (${authorDisplayLabel(response)})`}
        onClick={() => mutation.mutate()}
        data-testid={helpful ? "response-helpful-remove" : "response-helpful-choose"}
      >
        {mutation.isPending ? tCommon("updating") : label}
      </Button>
      {mutation.error ? (
        <p className="m-0 w-full text-sm text-destructive" role="alert">
          {mutation.error instanceof ApiRequestError
            ? tErrors(
                mapApiError({
                  status: mutation.error.status,
                  body: { error: mutation.error.code },
                }),
              )
            : tCommon("unknownError")}
        </p>
      ) : null}
    </>
  );
}

async function readJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { credentials: "include" });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return (await res.json()) as T;
}

/**
 * Under the reply that helped: a +1 on the spot. Offered, never given by
 * itself: it names a skill and can stay on Intuition for good.
 */
export function HelperRecognition({
  member,
  tags,
}: {
  member: { id: string; name: string };
  /** Tags of the request: a skill among them is selected first. */
  tags: string[];
}) {
  const t = useTranslations("helpRequest");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const eligibilityKey = ["certification-eligibility", member.id];
  const eligibility = useQuery({
    queryKey: eligibilityKey,
    queryFn: () =>
      readJson<CertificationEligibilityResponse>(
        `/api/users/${encodeURIComponent(member.id)}/certifications/eligibility`,
      ),
    staleTime: 60_000,
    retry: false,
  });
  const skills = useQuery({
    queryKey: ["skills-catalog"],
    queryFn: async () => (await readJson<SkillsResponse>("/api/skills")).items,
    staleTime: 300_000,
    retry: false,
  });

  if (!eligibility.data?.eligible || !skills.data) return null;

  const attested = new Set(eligibility.data.attestedSkillIds);
  const given = skills.data.filter((skill) => attested.has(skill.id));
  const remaining = skills.data.filter((skill) => !attested.has(skill.id));
  const wanted = new Set(tags.map((tag) => tag.trim().toLowerCase()));
  const matching = (skill: Skill) =>
    wanted.has(skill.slug.toLowerCase()) || wanted.has(skill.label.toLowerCase());

  return (
    <div
      className="flex min-w-0 flex-col gap-3 border-t border-border pt-4"
      data-testid="helper-recognition"
    >
      {given.length > 0 ? (
        <p className="m-0 text-sm text-copy" data-testid="helper-recognition-given">
          {t("recognitionGiven", {
            name: member.name,
            skills: new Intl.ListFormat(locale).format(given.map((skill) => skill.label)),
          })}
        </p>
      ) : (
        <p className="m-0 max-w-[36rem] text-sm text-muted-foreground">
          {t("recognitionHint", { name: member.name })}
        </p>
      )}
      {remaining.length > 0 ? (
        <SkillCertificationForm
          // A new form after each +1: its first choice may have changed.
          key={given.length}
          recipientId={member.id}
          recipientName={member.name}
          skills={remaining}
          defaultSkillId={remaining.find(matching)?.id}
          again={given.length > 0}
          onGiven={() => void queryClient.invalidateQueries({ queryKey: eligibilityKey })}
        />
      ) : null}
      {given.length > 0 ? <MemberSigningPrompt /> : null}
    </div>
  );
}
