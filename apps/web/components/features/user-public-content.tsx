import type {
  ExperienceCertification,
  HelpRequest,
  Project,
  PublicUserResponse,
  Response,
  UserConnectionResponse,
  UserConnectionsResponse,
  UserContactResponse,
  UserMissionsResponse,
  UserResourceScoreResponse,
} from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import { Button } from "@allaboard/ui/components/button";
import { Card, CardContent } from "@allaboard/ui/components/card";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import { PanelNote } from "@allaboard/ui/components/panel";
import { Row, RowFooter, RowText, Rows } from "@allaboard/ui/components/rows";
import { typeset } from "@allaboard/ui/lib/typeset";

import { MemberContactNotice, MemberMenu } from "@/components/features/member-contact";
import { MemberConnection } from "@/components/features/member-connection";
import { PostCard } from "@/components/features/post-card";
import { ProfileAvatar } from "@/components/features/profile-avatar";
import { ProjectInviteDialog } from "@/components/features/project-invite-dialog";
import { StartConversationButton } from "@/components/features/start-conversation-button";
import {
  UserCertificationsCard,
  type UserCertificationsData,
} from "@/components/features/user-certifications-card";
import { UserCrewCard } from "@/components/features/user-crew-card";
import { UserExperiencesCard } from "@/components/features/user-experiences-card";
import { UserMissionsCard } from "@/components/features/user-missions-card";
import { UserProjectsCard } from "@/components/features/user-projects-card";
import { UserProfilePagination } from "@/components/features/user-profile-pagination";
import { UserResourceScoreCard } from "@/components/features/user-resource-score-card";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { excerpt } from "@/lib/excerpt";
import { formatDateTime } from "@/lib/format-datetime";
import { getPostCardLabels } from "@/lib/post-card-labels";
import { roleLabel } from "@/lib/role-label";
import {
  publicUserHref,
  type PublicUserPageParams,
} from "@/lib/user-search-params";

type Props = {
  userId: string;
  data: PublicUserResponse;
  params: PublicUserPageParams;
  viewerId?: string | null;
  /** Skill +1s; the card is hidden when they could not be loaded. */
  certifications?: UserCertificationsData | null;
  /** Mission experiences; the card is hidden when they could not be loaded. */
  experiences?: ExperienceCertification[] | null;
  /** Missions they posted (missions.md, slice 10); hidden when unavailable or empty. */
  missions?: UserMissionsResponse | null;
  /** Member projects; the card is hidden when they could not be loaded. */
  projects?: Project[] | null;
  /** Votes on their published resources; hidden when unavailable or empty. */
  resourceScore?: UserResourceScoreResponse | null;
  /** The viewer's own projects this member can be invited to (projects.md, slice 9). */
  inviteProjects?: { id: string; title: string }[];
  /** Write, report, block (connections.md, slice 2). Null when it could not be loaded. */
  contact?: UserContactResponse | null;
  /** In each other's crew, or a request between them (slice 3). Null when it could not be loaded. */
  connection?: UserConnectionResponse | null;
  /** Their crew, when the viewer is in it and may see it (slice 4). */
  crew?: UserConnectionsResponse | null;
};

function ResponseListItem({
  item,
  locale,
  label,
}: {
  item: Response;
  locale: AppLocale;
  label: string;
}) {
  return (
    <Row
      as="article"
      data-testid="user-response-item"
      footer={
        <RowFooter
          meta={<span>{formatDateTime(item.createdAt ?? new Date(0).toISOString(), locale)}</span>}
        >
          <Button variant="quiet" size="sm" asChild>
            <Link href={`/requests/${item.helpRequestId}`}>{label}</Link>
          </Button>
        </RowFooter>
      }
    >
      <RowText className="mt-0">{excerpt(item.body, 280)}</RowText>
    </Row>
  );
}

export async function UserPublicContent({
  userId,
  data,
  params,
  viewerId,
  certifications,
  experiences,
  missions = null,
  projects,
  resourceScore,
  inviteProjects,
  contact,
  connection,
  crew,
}: Props) {
  const t = await getTranslations("profile.public");
  const tFeed = await getTranslations("feed");
  const tRoles = await getTranslations("admin.users");
  const locale = (await getLocale()) as AppLocale;
  const { profile } = data;

  const postCardLabels = await getPostCardLabels(locale);

  const posts = data.tab === "posts" ? (data.items as HelpRequest[]) : [];
  const responses = data.tab === "responses" ? (data.items as Response[]) : [];
  const isSomeoneElse = Boolean(viewerId) && viewerId !== userId;
  const member = { id: userId, name: profile.displayName };
  const canWrite = !contact?.contactBlocker;

  return (
    <Page>
      <PageHeader
        back={<Link href="/">{tFeed("backToFeed")}</Link>}
        leading={<ProfileAvatar name={profile.displayName} src={profile.avatarUrl} />}
        title={profile.displayName}
        description={profile.headline ? typeset(profile.headline) : undefined}
        meta={
          <>
            <span className="text-copy">{roleLabel(profile.role, (key) => tRoles(key))}</span>
            {profile.educationLevel ? (
              <span>{profile.educationLevel}</span>
            ) : null}
            {profile.stats.responsesCount > 0 ? (
              <span>{t("responsesTotal", { count: profile.stats.responsesCount })}</span>
            ) : null}
            {profile.stats.postsCount > 0 ? (
              <span>{t("postsTotal", { count: profile.stats.postsCount })}</span>
            ) : null}
            {profile.competenceSubjects?.length ? (
              <span>
                {t("subjects", {
                  subjects: profile.competenceSubjects.map((subject) => subject.name).join(", "),
                })}
              </span>
            ) : null}
            {profile.githubLogin ? (
              <a
                href={`https://github.com/${profile.githubLogin}`}
                target="_blank"
                rel="noopener noreferrer me"
                className="link-quiet break-all"
                data-testid="user-github"
              >
                {t("github", { login: profile.githubLogin })}
              </a>
            ) : null}
          </>
        }
        actions={
          isSomeoneElse ?
            <>
              {/* A block refuses invitations too. */}
              {inviteProjects?.length && contact?.contactBlocker !== "blocked" ?
                <ProjectInviteDialog member={member} projects={inviteProjects} canWrite={canWrite} />
              : null}
              {canWrite ?
                <StartConversationButton recipientId={member.id} recipientName={member.name} />
              : null}
              {contact ?
                <MemberMenu
                  prominent
                  member={member}
                  blockedByMe={contact.blockedByMe}
                  reportConversationId={contact.reportConversationId}
                  hasRequest={connection?.state === "incoming"}
                  connected={connection?.state === "connected"}
                />
              : null}
            </>
          : undefined
        }
      >
        {isSomeoneElse && contact ? <MemberContactNotice member={member} contact={contact} /> : null}
        {isSomeoneElse && connection ?
          <MemberConnection member={member} connection={connection} />
        : null}
      </PageHeader>

      {profile.bio ? (
        <section aria-label={t("aboutTitle")}>
          <h2 className="text-heading m-0 text-foreground">{t("aboutTitle")}</h2>
          <p className="mt-2 mb-0 max-w-[36rem] leading-[1.65] text-copy">{typeset(profile.bio)}</p>
        </section>
      ) : null}

      {certifications ?
        <UserCertificationsCard
          userId={userId}
          displayName={profile.displayName}
          viewerId={viewerId}
          data={certifications}
        />
      : null}

      {resourceScore && resourceScore.resources > 0 ?
        <UserResourceScoreCard score={resourceScore} />
      : null}

      {experiences ?
        <UserExperiencesCard
          items={experiences}
          isOwnProfile={Boolean(viewerId) && viewerId === userId}
        />
      : null}

      {missions ? <UserMissionsCard {...missions} /> : null}

      {projects ?
        <UserProjectsCard
          userId={userId}
          items={projects}
          isOwnProfile={Boolean(viewerId) && viewerId === userId}
        />
      : null}

      {crew ? <UserCrewCard userId={userId} crew={crew} params={params} /> : null}

      <Card className="gap-0 pb-0">
        <div className="flex flex-wrap gap-2 px-(--gutter) pb-5">
          <Button variant="choice" size="sm" asChild>
            <Link
              href={publicUserHref(userId, { ...params, tab: "posts", page: 1 })}
              aria-current={params.tab === "posts" ? "page" : undefined}
            >
              {t("tabPosts")}
            </Link>
          </Button>
          <Button variant="choice" size="sm" asChild>
            <Link
              href={publicUserHref(userId, {
                ...params,
                tab: "responses",
                page: 1,
              })}
              aria-current={params.tab === "responses" ? "page" : undefined}
            >
              {t("tabResponses")}
            </Link>
          </Button>
        </div>
        <CardContent className="inset-rule px-0">
          {data.tab === "posts" && posts.length === 0 ? (
            <PanelNote>{t("emptyPosts")}</PanelNote>
          ) : null}
          {data.tab === "responses" && responses.length === 0 ? (
            <PanelNote>{t("emptyResponses")}</PanelNote>
          ) : null}

          {data.tab === "posts" && posts.length > 0 ? (
            <Rows bare>
              {posts.map((item) => (
                <li key={item.id}>
                  <PostCard item={item} labels={postCardLabels} />
                </li>
              ))}
            </Rows>
          ) : null}

          {data.tab === "responses" && responses.length > 0 ? (
            <Rows bare>
              {responses.map((item) => (
                <li key={item.id}>
                  <ResponseListItem
                    item={item}
                    locale={locale}
                    label={t("responseOnRequest")}
                  />
                </li>
              ))}
            </Rows>
          ) : null}
        </CardContent>
      </Card>

      <UserProfilePagination
        userId={userId}
        params={params}
        page={data.pagination.page}
        limit={data.pagination.limit}
        total={data.pagination.total}
      />
    </Page>
  );
}
