import type {
  CertificationEligibilityResponse,
  Skill,
  SkillCertificationGroup,
  UserProjectSkillVouchesResponse,
} from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import { PlusOnes } from "@allaboard/ui/components/plus-ones";
import { Recognition } from "@allaboard/ui/components/recognition";
import { Node, Row, RowMeta, Rows, RowText, RowTitle } from "@allaboard/ui/components/rows";
import { cn } from "@allaboard/ui/lib/utils";

import { CertificationWithdrawButton } from "@/components/features/certification-withdraw-button";
import { MemberSigningPrompt } from "@/components/features/member-signing-prompt";
import { SkillCertificationForm } from "@/components/features/skill-certification-form";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatShortDateTime } from "@/lib/format-datetime";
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

  const received = groups.reduce((sum, group) => sum + group.count, 0);
  const hasFooter =
    groups.length === 0 ||
    projectVouches.length > 0 ||
    Boolean(disclosure) ||
    Boolean(eligibility) ||
    (Boolean(viewerId) && !isOwnProfile);

  return (
    <section
      id={CERTIFICATIONS_ANCHOR}
      className="flex scroll-mt-28 flex-col gap-4"
      data-testid="user-certifications"
    >
      <Recognition
        figure={
          received > 0 ? <PlusOnes figure text={t("count", { count: received })} /> : undefined
        }
      >
        <h2 className="text-heading m-0 text-foreground">{t("title")}</h2>
        <p className="mt-1.5 mb-0 max-w-[26rem] text-sm leading-relaxed text-copy">
          {t("description")}
        </p>
      </Recognition>

      <div className="surface-card overflow-hidden">
        {groups.length > 0 ?
          <Rows bare>
            {groups.map((group) => (
              <li key={group.skill.id}>
                <Row
                  data-testid="certification-group"
                  node={<Node on={group.count > 0} color="var(--honey)" />}
                  head={<RowTitle as="h3">{group.skill.label}</RowTitle>}
                  status={
                    group.count > 0 ?
                      <PlusOnes className="text-[1.35rem]" text={t("count", { count: group.count })} />
                    : undefined
                  }
                >
                  {vouchesBySkill.has(group.skill.id) ?
                    <RowMeta className="mt-1" data-testid="certification-project-vouches">
                      {t("projectVouches", { count: vouchesBySkill.get(group.skill.id)! })}
                    </RowMeta>
                  : null}
                  {group.items.length > 0 ?
                    <ul className="m-0 mt-2.5 flex list-none flex-col gap-3 p-0">
                      {group.items.map((item) => (
                        <li key={item.id}>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                              <RowMeta className="facts gap-x-0">
                                <Link href={`/users/${item.attester.id}`} className="link-quiet">
                                  {item.attester.displayName}
                                </Link>
                                <span>{formatShortDateTime(item.createdAt, locale)}</span>
                              </RowMeta>
                              {viewerId && item.attester.id === viewerId ?
                                <CertificationWithdrawButton
                                  recipientId={userId}
                                  certificationId={item.id}
                                  published={Boolean(item.proof)}
                                />
                              : null}
                            </div>
                            {item.comment ?
                              <RowText className="mt-0.5">{item.comment}</RowText>
                            : null}
                            {item.proof ?
                              <RowMeta className="mt-0.5">
                                {certificationProofUrl(item.proof) ?
                                  <a
                                    href={certificationProofUrl(item.proof)!}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    data-testid="certification-proof-link"
                                  >
                                    {t("proofLink")}
                                  </a>
                                : <span data-testid="certification-proof-published">
                                    {t("proofPublished")}
                                  </span>
                                }
                              </RowMeta>
                            : null}
                          </div>
                        </li>
                      ))}
                    </ul>
                  : null}
                </Row>
              </li>
            ))}
          </Rows>
        : null}

        <div
          className={cn(
            "flex flex-col gap-5 px-(--gutter) py-6",
            groups.length > 0 && "inset-rule",
            !hasFooter && "hidden",
          )}
        >
          {groups.length === 0 ?
            <p className="m-0 text-sm text-copy">
              {isOwnProfile ? t("emptyOwn") : t("empty")}
            </p>
          : null}

          {projectVouches.length > 0 ?
            <p className="m-0 text-meta leading-relaxed text-muted-foreground">
              {t("projectVouchesNote")}
            </p>
          : null}

          {disclosure ?
            <p
              className="m-0 text-meta leading-relaxed text-muted-foreground"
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
        </div>
      </div>
    </section>
  );
}
