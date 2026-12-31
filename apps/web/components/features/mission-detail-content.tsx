import type { Mission, MissionInvitationsResponse } from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import { Badge } from "@allaboard/ui/components/badge";
import { Card, CardContent } from "@allaboard/ui/components/card";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import { typeset, typesetTitle } from "@allaboard/ui/lib/typeset";

import { CopyLinkButton } from "@/components/features/copy-link-button";
import { MissionApplyPanel } from "@/components/features/mission-apply-panel";
import { MissionHideButton } from "@/components/features/mission-hide-button";
import { MissionInvitePanel } from "@/components/features/mission-invite-panel";
import { MissionAuthorCard } from "@/components/features/mission-record";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatDate } from "@/lib/format-datetime";
import { missionPlace } from "@/lib/mission-place";

type Props = {
  mission: Mission;
  viewerId: string;
  viewerIsAdmin: boolean;
  signedIn: boolean;
  /** Skills the viewer has an alert for, once this mission takes no application. */
  alerts: string[] | null;
  /** For the author: who was invited, and who can be. */
  invitations: MissionInvitationsResponse | null;
};

export async function MissionDetailContent({
  mission,
  viewerId,
  viewerIsAdmin,
  signedIn,
  alerts,
  invitations,
}: Props) {
  const t = await getTranslations("missions");
  const locale = (await getLocale()) as AppLocale;
  const place = missionPlace(t, mission);

  return (
    <Page>
      <PageHeader
        back={
          // The list needs a session.
          signedIn ? <Link href="/missions">{t("backToList")}</Link> : undefined
        }
        title={typesetTitle(mission.title)}
        titleTestId="mission-title"
        meta={
          <>
            <span>
              <Badge variant={mission.status === "in_progress" ? "info" : "default"}>
                {t(`status.${mission.status}`)}
              </Badge>
            </span>
            {mission.hidden ?
              <span>
                <Badge variant="destructive" data-testid="mission-hidden">
                  {t("moderation.hidden")}
                </Badge>
              </span>
            : null}
            <span>{t(`kind.${mission.kind}`)}</span>
            <span>
              {t.rich("postedBy", {
                author: () => (
                  <Link href={`/users/${mission.author.id}`} className="link-quiet">
                    {mission.author.displayName}
                  </Link>
                ),
              })}
            </span>
          </>
        }
        actions={
          mission.author.id === viewerId ?
            <MissionApplyPanel mission={mission} viewerId={viewerId} />
          : <CopyLinkButton />
        }
      />
      <Card>
        <CardContent className="flex flex-col gap-6">
          <p className="m-0 max-w-[36rem] leading-[1.7] whitespace-pre-line text-copy">
            {typeset(mission.description)}
          </p>

          <dl className="m-0 flex flex-wrap gap-x-12 gap-y-4 border-t border-border pt-5 max-sm:flex-col">
            {place ?
              <div>
                <dt className="text-label text-muted-foreground">{t("whereLabel")}</dt>
                <dd className="mt-0.5 mb-0 ml-0 text-foreground" data-testid="mission-place">
                  {place}
                </dd>
              </div>
            : null}
            {mission.workload ?
              <div>
                <dt className="text-label text-muted-foreground">{t("workloadLabel")}</dt>
                <dd className="mt-0.5 mb-0 ml-0 text-foreground">{mission.workload}</dd>
              </div>
            : null}
            <div>
              <dt className="text-label text-muted-foreground">{t("placesLabel")}</dt>
              <dd className="mt-0.5 mb-0 ml-0 text-foreground">
                {t("placesTaken", { accepted: mission.acceptedCount, places: mission.places })}
              </dd>
            </div>
            {mission.skills.length > 0 ?
              <div>
                <dt className="text-label text-muted-foreground">{t("form.skills")}</dt>
                <dd className="mt-0.5 mb-0 ml-0 text-foreground">
                  {mission.skills.map((skill) => skill.label).join(", ")}
                </dd>
              </div>
            : null}
            {mission.compensation ?
              <div>
                <dt className="text-label text-muted-foreground">{t("compensationLabel")}</dt>
                <dd className="mt-0.5 mb-0 ml-0 text-foreground">{mission.compensation}</dd>
              </div>
            : null}
            {mission.startsAt || mission.endsAt ?
              <div>
                <dt className="text-label text-muted-foreground">{t("datesLabel")}</dt>
                <dd className="mt-0.5 mb-0 ml-0 text-foreground">
                  {[mission.startsAt, mission.endsAt]
                    .map((date) => (date ? formatDate(date, locale) : "…"))
                    .join(" → ")}
                </dd>
              </div>
            : null}
            {mission.applyBy ?
              <div>
                <dt className="text-label text-muted-foreground">{t("applyByLabel")}</dt>
                <dd className="mt-0.5 mb-0 ml-0 text-foreground" data-testid="mission-apply-by">
                  {formatDate(mission.applyBy, locale)}
                </dd>
              </div>
            : null}
            {mission.githubRepoUrl ?
              <div>
                <dt className="text-label text-muted-foreground">{t("repoLabel")}</dt>
                <dd className="mt-0.5 mb-0 ml-0">
                  <a
                    href={mission.githubRepoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="link break-all"
                    data-testid="mission-repo-link"
                  >
                    {mission.githubRepoUrl.replace(/^https:\/\/github\.com\//, "")}
                  </a>
                </dd>
              </div>
            : null}
          </dl>

        </CardContent>
      </Card>

      {/* Missing for a moment when the API is older than the site. */}
      {mission.authorRecord ?
        <MissionAuthorCard author={mission.author} record={mission.authorRecord} />
      : null}

      {mission.author.id === viewerId ?
        // Hidden: the link opens for nobody else.
        mission.hidden ? null : (
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <p className="m-0 max-w-[30rem] text-copy">{t("shareHint")}</p>
              <CopyLinkButton />
            </CardContent>
          </Card>
        )
      : <Card>
          <CardContent>
            <MissionApplyPanel
              mission={mission}
              viewerId={viewerId}
              signedIn={signedIn}
              alerts={alerts}
            />
          </CardContent>
        </Card>
      }
      {invitations ? <MissionInvitePanel missionId={mission.id} data={invitations} /> : null}
      {viewerIsAdmin ?
        <MissionHideButton missionId={mission.id} hidden={mission.hidden === true} />
      : null}
    </Page>
  );
}
