"use client";

import type { MissionProofs as Proofs } from "@allaboard/types";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { typesetTitle } from "@allaboard/ui/lib/typeset";

import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatDate } from "@/lib/format-datetime";

/** Nothing at all to show for this mission. */
export function hasNoProof(proofs: Proofs): boolean {
  return (
    proofs.missions.total === 0 &&
    proofs.projects.total === 0 &&
    proofs.skills.every((one) => one.peers + one.projectVoters + one.missions === 0)
  );
}

/** A skill line counts missions: their meaning needs a word of explanation. */
export function countsMissions(proofs: Proofs | undefined): boolean {
  return proofs?.skills.some((one) => one.missions > 0) ?? false;
}

function Joined({ items }: { items: ReactNode[] }) {
  return items.map((item, index) => (
    <span key={index}>
      {index > 0 ? ", " : null}
      {item}
    </span>
  ));
}

/** Facts from a public profile, for the skills a mission wants (missions.md, slice 4). */
export function MissionProofs({ proofs }: { proofs: Proofs }) {
  const t = useTranslations("missions.proofs");
  const tRepo = useTranslations("projects.repo");
  const locale = useLocale() as AppLocale;

  return (
    <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm leading-relaxed text-copy">
      {proofs.skills.map(({ skill, peers, projectVoters, missions }) => {
        // Apart, never added: they do not say the same thing.
        const said = [
          peers > 0 ? t("peers", { count: peers }) : null,
          projectVoters > 0 ? t("projectVoters", { count: projectVoters }) : null,
          missions > 0 ? t("skillMissions", { count: missions }) : null,
        ].filter(Boolean);
        return (
          <li key={skill.id}>
            <span className="text-foreground">{skill.label}</span>
            {t("colon")}
            {said.length > 0 ?
              said.join(" · ")
            : <span className="text-muted-foreground">{t("nothingYet")}</span>}
          </li>
        );
      })}
      {proofs.missions.total > 0 ?
        <li>
          {t("missions", { count: proofs.missions.total })}
          {t("colon")}
          <Joined
            items={proofs.missions.latest.map((one) =>
              t.rich(one.hidden ? "hiddenMission" : "mission", {
                title: () =>
                  one.hidden ? null : (
                    <Link href={`/missions/${one.id}`} className="link-quiet">
                      {typesetTitle(one.title)}
                    </Link>
                  ),
                author: one.author.displayName,
                date: formatDate(one.validatedAt, locale),
              }),
            )}
          />
        </li>
      : null}
      {proofs.projects.total > 0 ?
        <li>
          {t(proofs.skills.length > 0 ? "matchingProjects" : "projects", {
            count: proofs.projects.total,
          })}
          {t("colon")}
          <Joined
            items={proofs.projects.best.map((project) => (
              <>
                <Link href={`/projects/${project.id}`} className="link-quiet">
                  {typesetTitle(project.title)}
                </Link>
                {project.repoProof ?
                  <span className="text-muted-foreground">
                    {" "}
                    {t("badge", { badge: tRepo(`badge.${project.repoProof.kind}`) })}
                  </span>
                : null}
              </>
            ))}
          />
        </li>
      : null}
    </ul>
  );
}

/** "2 of the 3 wanted skills have a +1, from 4 people". Null when the mission wants none. */
export function MissionProofsSummary({ proofs }: { proofs: Proofs }) {
  const t = useTranslations("missions.proofs");
  if (proofs.skills.length === 0) return null;
  return proofs.skillsWithPeers === 0 ?
      <>{t("summaryNone")}</>
    : <>
        {t("summary", {
          count: proofs.skillsWithPeers,
          total: proofs.skills.length,
          peers: proofs.peers,
        })}
      </>;
}

/** On the author's board. Once they have chosen, the detail folds. */
export function ApplicantProofs({ proofs, folded }: { proofs: Proofs; folded: boolean }) {
  const t = useTranslations("missions.proofs");
  if (hasNoProof(proofs)) {
    return folded ? null : (
        <p className="mt-2 mb-3 text-sm text-muted-foreground" data-testid="applicant-proofs">
          {t("nobodyYet")}
        </p>
      );
  }
  if (folded) {
    return (
      <details className="mt-2 text-sm" data-testid="applicant-proofs">
        <summary className="cursor-pointer text-muted-foreground">{t("show")}</summary>
        <div className="mt-2">
          <MissionProofs proofs={proofs} />
        </div>
      </details>
    );
  }
  return (
    <div className="mt-2 mb-3 flex flex-col gap-1" data-testid="applicant-proofs">
      {proofs.skills.length > 0 ?
        <p className="m-0 text-sm font-semibold text-foreground">
          <MissionProofsSummary proofs={proofs} />
        </p>
      : null}
      <MissionProofs proofs={proofs} />
    </div>
  );
}

/** Above the message, before applying: exactly what the author will read. */
export function OwnProofs({ proofs, viewerId }: { proofs: Proofs; viewerId: string }) {
  const t = useTranslations("missions.proofs");
  return (
    <section
      className="flex flex-col gap-2 border-b border-border pb-5"
      aria-labelledby="own-proofs-title"
      data-testid="own-proofs"
    >
      <h2 id="own-proofs-title" className="text-heading m-0 text-foreground">
        {t("ownTitle")}
      </h2>
      <p className="m-0 text-sm text-muted-foreground">{t("ownHint")}</p>
      {hasNoProof(proofs) ?
        <p className="m-0 text-sm text-copy">
          {t.rich("ownNothing", {
            profile: (text) => (
              <Link href={`/users/${viewerId}`} className="link">
                {text}
              </Link>
            ),
          })}
        </p>
      : <>
          {proofs.skills.length > 0 ?
            <p className="m-0 text-sm font-semibold text-foreground">
              <MissionProofsSummary proofs={proofs} />
            </p>
          : null}
          <MissionProofs proofs={proofs} />
          {countsMissions(proofs) ?
            <p className="m-0 text-meta text-muted-foreground">{t("missionsNote")}</p>
          : null}
        </>
      }
    </section>
  );
}
