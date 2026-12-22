import type {
  CertificationEligibilityResponse,
  Skill,
  SkillCertificationGroup,
  UserProjectSkillVouchesResponse,
} from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import { Badge } from "@allaboard/ui/components/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@allaboard/ui/components/card";

import { CertificationWithdrawButton } from "@/components/features/certification-withdraw-button";
import { MemberSigningPrompt } from "@/components/features/member-signing-prompt";
import { SkillCertificationForm } from "@/components/features/skill-certification-form";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatDateTime } from "@/lib/format-datetime";
import { CERTIFICATIONS_ANCHOR } from "@/lib/certifications-anchor";
import { certificationDisclosure, certificationProofUrl } from "@/lib/intuition-proof";

export type UserCertificationsData = {
  groups: SkillCertificationGroup[];
  /** Null when the viewer is signed out or looks at their own profile. */
  eligibility: CertificationEligibilityResponse | null;
  skills: Skill[];
  /** "Recognised through their projects" (projects.md, slice 7); empty when unavailable. */
  projectVouches: UserProjectSkillVouchesResponse["items"];
};

type Props = {
  userId: string;
  displayName: string;
  viewerId?: string | null;
  data: UserCertificationsData;
};

export async function UserCertificationsCard({
  userId,
  displayName,
  viewerId,
  data,
}: Props) {
  const t = await getTranslations("profile.public.certifications");
  const locale = (await getLocale()) as AppLocale;
  const { eligibility, projectVouches } = data;
  // Skills vouched for through projects but without a peer +1 still show,
  // with only their project line (slice 7). Never added to peer counts.
  const vouchesBySkill = new Map(projectVouches.map((item) => [item.skill.id, item.voters]));
  const groups: SkillCertificationGroup[] = [
    ...data.groups,
    ...projectVouches
      .filter((item) => !data.groups.some((group) => group.skill.id === item.skill.id))
      .map((item) => ({ skill: item.skill, count: 0, items: [] })),
  ];
  const attested = new Set(eligibility?.attestedSkillIds ?? []);
  const remainingSkills = data.skills.filter((skill) => !attested.has(skill.id));
  const isOwnProfile = Boolean(viewerId) && viewerId === userId;
  // Who signed the +1s shown (ADR 0011 §2): the attesters' own accounts, or
  // All-Aboard on their behalf (ADR 0009), or both.
  const disclosure = certificationDisclosure(
    groups.flatMap((group) => group.items.map((item) => item.proof)),
  );

  return (
    <Card
      id={CERTIFICATIONS_ANCHOR}
      className="mb-6 scroll-mt-24"
      data-testid="user-certifications"
    >
      <CardHeader>
        <CardTitle className="text-lg">{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {groups.length === 0 ?
          <p className="m-0 text-sm text-muted-foreground">
            {isOwnProfile ? t("emptyOwn") : t("empty")}
          </p>
        : <ul className="m-0 flex list-none flex-col gap-4 p-0">
            {groups.map((group) => (
              <li key={group.skill.id} data-testid="certification-group">
                <div className="mb-2 flex items-center gap-2">
                  <Badge variant="secondary">{group.skill.label}</Badge>
                  {group.count > 0 ?
                    <span className="text-sm text-muted-foreground">
                      {t("count", { count: group.count })}
                    </span>
                  : null}
                </div>
                {vouchesBySkill.has(group.skill.id) ?
                  <p
                    className="mt-0 mb-2 pl-2 text-sm text-muted-foreground"
                    data-testid="certification-project-vouches"
                  >
                    {t("projectVouches", { count: vouchesBySkill.get(group.skill.id)! })}
                  </p>
                : null}
                <ul className="m-0 flex list-none flex-col gap-2 p-0 pl-2">
                  {group.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-start justify-between gap-3 border-l border-border pl-3"
                    >
                      <div className="min-w-0">
                        <p className="m-0 text-sm">
                          <Link
                            href={`/users/${item.attester.id}`}
                            className="font-medium text-foreground hover:text-primary hover:underline"
                          >
                            {item.attester.displayName}
                          </Link>{" "}
                          <span className="text-xs text-muted-foreground">
                            {formatDateTime(item.createdAt, locale)}
                          </span>
                        </p>
                        {item.comment ?
                          <p className="mt-1 mb-0 text-sm leading-relaxed text-muted-foreground">
                            {item.comment}
                          </p>
                        : null}
                        {item.proof ?
                          <p className="mt-1 mb-0 text-xs text-muted-foreground">
                            {certificationProofUrl(item.proof) ?
                              <a
                                href={certificationProofUrl(item.proof)!}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-primary hover:underline"
                                data-testid="certification-proof-link"
                              >
                                {t("proofLink")}
                              </a>
                            : <span data-testid="certification-proof-published">
                                {t("proofPublished")}
                              </span>
                            }
                          </p>
                        : null}
                      </div>
                      {viewerId && item.attester.id === viewerId ?
                        <CertificationWithdrawButton
                          recipientId={userId}
                          certificationId={item.id}
                          published={Boolean(item.proof)}
                        />
                      : null}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        }

        {projectVouches.length > 0 ?
          <p className="m-0 text-xs leading-relaxed text-muted-foreground">
            {t("projectVouchesNote")}
          </p>
        : null}

        {disclosure ?
          <p
            className="m-0 text-xs leading-relaxed text-muted-foreground"
            data-testid="certification-proof-disclosure"
          >
            {t(disclosure)}
          </p>
        : null}

        {viewerId && !isOwnProfile ?
          // The viewer's own +1s, still to sign on Intuition (ADR 0011 §3).
          <MemberSigningPrompt />
        : null}

        {eligibility ?
          eligibility.eligible ?
            <SkillCertificationForm
              recipientId={userId}
              recipientName={displayName}
              skills={remainingSkills}
            />
          : <p
              className="m-0 text-sm text-muted-foreground"
              data-testid="certification-not-eligible"
            >
              {t("notEligible", { name: displayName })}
            </p>
        : null}
      </CardContent>
    </Card>
  );
}
