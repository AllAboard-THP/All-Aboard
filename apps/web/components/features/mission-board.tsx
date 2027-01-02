"use client";

import type {
  Mission,
  MissionAnswerTimes,
  MissionApplication,
  MyMissionApplicationsResponse,
  MyMissionInvitationsResponse,
  MyMissionsResponse,
} from "@allaboard/types";
import { useMutation } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { Alert, AlertDescription } from "@allaboard/ui/components/alert";
import { Badge } from "@allaboard/ui/components/badge";
import { Button } from "@allaboard/ui/components/button";
import { Input } from "@allaboard/ui/components/input";
import { Page, PageHeader, SectionHeader } from "@allaboard/ui/components/page-header";
import { Panel, PanelNote } from "@allaboard/ui/components/panel";
import {
  Node,
  Row,
  RowFooter,
  RowMeta,
  Rows,
  RowText,
  RowTitle,
} from "@allaboard/ui/components/rows";
import { Textarea } from "@allaboard/ui/components/textarea";
import { typesetTitle } from "@allaboard/ui/lib/typeset";

import { MissionAnswersSeen } from "@/components/features/mission-answers-seen";
import { MissionEndDialog, type MissionEnding } from "@/components/features/mission-end-dialog";
import { MissionInvitationAnswer } from "@/components/features/mission-invitation-answer";
import { ApplicantProofs, countsMissions } from "@/components/features/mission-proofs";
import { PushToggle } from "@/components/features/push-toggle";
import { StartConversationButton } from "@/components/features/start-conversation-button";
import { Link, useRouter } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatDate, formatShortDateTime } from "@/lib/format-datetime";
import { certificationProofUrl } from "@/lib/intuition-proof";
import { shownApplicationStatus } from "@/lib/mission-application-status";
import { missionPlace } from "@/lib/mission-place";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";
import {
  decideApplication,
  declinePendingApplications,
  deleteMission,
  updateApplication,
  updateMission,
  validateApplication,
  withdrawMyApplication,
  withdrawValidation,
} from "@/lib/mission-client";

const COMMENT_MAX = 280;

/** One mutation with refresh on success and a translated error. */
function useAction<TArgs extends unknown[]>(fn: (...args: TArgs) => Promise<unknown>) {
  const router = useRouter();
  const tErrors = useTranslations("errors");
  const mutation = useMutation({
    mutationFn: (args: TArgs) => fn(...args),
    onSuccess: () => router.refresh(),
  });
  const error =
    mutation.error instanceof ApiRequestError ?
      tErrors(mapApiError({ status: mutation.error.status, body: { error: mutation.error.code } }))
    : mutation.error ? tErrors("unknown")
    : null;
  return {
    run: (...args: TArgs) => mutation.mutate(args),
    pending: mutation.isPending,
    error,
    reset: mutation.reset,
  };
}

function ErrorLine({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Alert variant="destructive" className="mt-2">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

function ProofLink({ application }: { application: MissionApplication }) {
  const t = useTranslations("missions.board");
  const proof = application.validation?.proof;
  if (!application.validation) return null;
  if (!proof) return <span>{t("proofPending")}</span>;
  const url = certificationProofUrl(proof);
  return url ?
      <a href={url} target="_blank" rel="noopener noreferrer" className="link">
        {t("proofLink")}
      </a>
    : <span>{t("proofPublished")}</span>;
}

/** Where an application stands. Once the work is validated, that is what counts, in honey. */
function ApplicationState({
  mission,
  application,
  validatedTestId,
}: {
  mission: Mission;
  application: MissionApplication;
  validatedTestId?: string;
}) {
  const t = useTranslations("missions");
  if (application.validation) {
    return (
      <Badge variant="honey" data-testid={validatedTestId}>
        {t("board.validated")}
      </Badge>
    );
  }
  const status = shownApplicationStatus(mission, application.status);
  const variant =
    status === "accepted" ? "default"
    : status === "pending" ? "info"
    : "outline";
  return <Badge variant={variant}>{t(`applicationStatus.${status}`)}</Badge>;
}

function DeliverableLink({ href }: { href: string }) {
  const t = useTranslations("missions.board");
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="link">
      {t("deliverable")}
    </a>
  );
}

/** Nobody can be accepted until someone leaves, or until the author adds a place. */
const isFull = (mission: Mission) => mission.acceptedCount >= mission.places;

/** One applicant on the author's board: decide, validate, withdraw a validation. */
function ApplicantRow({
  mission,
  application,
}: {
  mission: Mission;
  application: MissionApplication;
}) {
  const t = useTranslations("missions.board");
  const locale = useLocale() as AppLocale;
  const [validating, setValidating] = useState(false);
  const [comment, setComment] = useState("");

  const decide = useAction((decision: "accepted" | "rejected") =>
    decideApplication(mission.id, application.id, { decision }),
  );
  const validate = useAction(() =>
    validateApplication(mission.id, application.id, {
      ...(comment.trim() ? { comment: comment.trim() } : {}),
    }).then(() => {
      setValidating(false);
      setComment("");
    }),
  );
  const unvalidate = useAction(() => withdrawValidation(mission.id, application.id));
  const pending = decide.pending || validate.pending || unvalidate.pending;

  /** Nobody can be accepted: the mission is over, or hidden by moderation. */
  const closed =
    mission.status === "completed" || mission.status === "cancelled" || mission.hidden === true;
  /** When the places are taken, the card says what to do instead (`fullNote`). */
  const canAccept = !closed && !isFull(mission);
  const canValidate =
    !mission.hidden &&
    application.status === "accepted" &&
    !application.validation &&
    (mission.status !== "cancelled" || Boolean(application.deliverableUrl));

  return (
    <li>
      <Row
        data-testid="mission-applicant"
        node={<Node on={application.status === "accepted"} />}
        head={
          <RowTitle as="h4">
            <Link href={`/users/${application.applicant.id}`}>
              {application.applicant.displayName}
            </Link>
          </RowTitle>
        }
        status={
          <ApplicationState
            mission={mission}
            application={application}
            validatedTestId="mission-applicant-validated"
          />
        }
        footer={
          <>
            <RowFooter
              meta={
                <>
                  <span>{formatShortDateTime(application.createdAt, locale)}</span>
                  {application.deliverableUrl ?
                    <DeliverableLink href={application.deliverableUrl} />
                  : null}
                  <ProofLink application={application} />
                </>
              }
            >
              {/* One gap for all: the quiet ones must not shift when they wrap. */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {application.status === "pending" && canAccept ?
                  <Button
                    size="sm"
                    variant="soft"
                    disabled={pending}
                    onClick={() => decide.run("accepted")}
                  >
                    {t("accept")}
                  </Button>
                : null}
                {canValidate && !validating ?
                  <Button
                    size="sm"
                    variant="soft"
                    disabled={pending}
                    onClick={() => setValidating(true)}
                    data-testid="mission-validate-open"
                  >
                    {t("validate")}
                  </Button>
                : null}
                {(application.status === "pending" || application.status === "accepted") &&
                !application.validation ?
                  <Button
                    size="sm"
                    variant="quiet"
                    className="not-first:ml-0"
                    disabled={pending}
                    onClick={() => decide.run("rejected")}
                  >
                    {t("reject")}
                  </Button>
                : null}
                {application.status === "rejected" && canAccept ?
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => decide.run("accepted")}
                  >
                    {t("accept")}
                  </Button>
                : null}
                {application.validation ?
                  <Button
                    size="sm"
                    variant="quiet"
                    className="not-first:ml-0"
                    disabled={pending}
                    onClick={() => unvalidate.run()}
                  >
                    {t("withdrawValidation")}
                  </Button>
                : null}
                <StartConversationButton
                  recipientId={application.applicant.id}
                  recipientName={application.applicant.displayName}
                  label={t("writeTo", { name: application.applicant.displayName })}
                  quiet
                />
              </div>
            </RowFooter>

            {validating ?
              <form
                className="mt-4 flex flex-col gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  validate.run();
                }}
              >
                <Textarea
                  rows={2}
                  maxLength={COMMENT_MAX}
                  value={comment}
                  placeholder={t("commentPlaceholder")}
                  aria-label={t("commentLabel")}
                  onChange={(event) => setComment(event.target.value)}
                />
                <p className="m-0 text-sm leading-relaxed text-muted-foreground">
                  {t("validateHint")}
                </p>
                <div className="flex gap-2">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={pending}
                    data-testid="mission-validate-confirm"
                  >
                    {t("validateConfirm")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setValidating(false)}
                  >
                    {t("cancel")}
                  </Button>
                </div>
              </form>
            : null}

            <ErrorLine message={decide.error ?? validate.error ?? unvalidate.error} />
          </>
        }
      >
        {application.leftAt ?
          <RowText data-testid="mission-applicant-left">
            {t("left", {
              name: application.applicant.displayName,
              date: formatDate(application.leftAt, locale),
            })}
          </RowText>
        : null}
        {application.proofs ?
          <ApplicantProofs proofs={application.proofs} folded={application.status !== "pending"} />
        : null}
        {application.joinedByInvitation ?
          <RowText className="mt-1 text-muted-foreground" data-testid="mission-joined">
            {t("joinedByInvitation")}
          </RowText>
        : <RowText className="mt-1 whitespace-pre-line">{application.message}</RowText>}
        {application.validation?.comment ?
          <RowText className="mt-1">{t("commentQuote", { comment: application.validation.comment })}</RowText>
        : null}
      </Row>
    </li>
  );
}

function AuthoredMissionCard({
  mission,
  applications,
  canPost,
}: {
  mission: Mission;
  applications: MissionApplication[];
  /** Without the right to post, there is nothing to copy it into. */
  canPost: boolean;
}) {
  const t = useTranslations("missions.board");
  const tMissions = useTranslations("missions");
  const [ending, setEnding] = useState<MissionEnding>("cancel");
  const [asking, setAsking] = useState(false);
  const setStatus = useAction((status: "open" | "in_progress") =>
    updateMission(mission.id, { status }),
  );
  const end = useAction(async (how: MissionEnding, declineWaiting: boolean) => {
    // First: once the mission is over, they would only read that it is closed.
    if (how === "decline" || declineWaiting) await declinePendingApplications(mission.id);
    if (how === "delete") await deleteMission(mission.id);
    else if (how !== "decline") {
      await updateMission(mission.id, { status: how === "cancel" ? "cancelled" : "completed" });
    }
    setAsking(false);
  });
  function ask(how: MissionEnding) {
    end.reset();
    setEnding(how);
    setAsking(true);
  }
  const closed = mission.status === "completed" || mission.status === "cancelled";
  /** Someone's work would vanish with it: the mission can only be cancelled. */
  const hasParticipant = applications.some((a) => a.status === "accepted" || a.validation);
  const copyHref = `/missions/new?from=${mission.id}`;
  const waiting = applications.filter((a) => a.status === "pending").length;
  /** Some applicants could be accepted, if there was a place for them. */
  const lacksPlaces =
    !closed &&
    !mission.hidden &&
    isFull(mission) &&
    applications.some((a) => a.status === "pending" || a.status === "rejected");
  /** Someone was chosen, or nobody will be: the others can be told at once. */
  const canDeclineOthers =
    waiting > 1 &&
    !mission.hidden &&
    (mission.status === "completed" || (!closed && mission.acceptedCount > 0));

  return (
    <Panel
      as="h3"
      data-testid="mission-board-card"
      title={<Link href={`/missions/${mission.id}`}>{typesetTitle(mission.title)}</Link>}
      description={
        <RowMeta className="facts gap-x-0">
          <span>
            <Badge
              variant={
                mission.status === "in_progress" ? "info"
                : mission.status === "cancelled" ? "outline"
                : "default"
              }
            >
              {tMissions(`status.${mission.status}`)}
            </Badge>
          </span>
          {mission.hidden ?
            <span>
              <Badge variant="destructive">{tMissions("moderation.hidden")}</Badge>
            </span>
          : null}
          <span>{tMissions(`kind.${mission.kind}`)}</span>
          <span>
            {tMissions("places", { accepted: mission.acceptedCount, places: mission.places })}
          </span>
        </RowMeta>
      }
      actions={
        closed ?
          canPost && !mission.hidden ?
            <Button size="sm" variant="outline" asChild>
              <Link href={copyHref} data-testid="mission-copy">
                {t("copy")}
              </Link>
            </Button>
          : undefined
        : (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" asChild>
              <Link href={`/missions/${mission.id}/edit`}>{tMissions("editCta")}</Link>
            </Button>
            {mission.status === "open" && mission.acceptedCount > 0 ?
              <Button
                size="sm"
                variant="soft"
                disabled={setStatus.pending}
                data-testid="mission-start"
                onClick={() => setStatus.run("in_progress")}
              >
                {t("start")}
              </Button>
            : null}
            <Button
              size="sm"
              variant="outline"
              disabled={setStatus.pending}
              data-testid="mission-complete"
              onClick={() => ask("complete")}
            >
              {t("complete")}
            </Button>
          </div>
        )
      }
    >
      {mission.hidden ?
        <PanelNote>{tMissions("moderation.hiddenNote")}</PanelNote>
      : mission.applicationsClosedReason === "ended" ?
        <PanelNote data-testid="mission-ended-note">{t("endedNote")}</PanelNote>
      : mission.applicationsClosedReason === "deadline" && !isFull(mission) ?
        <PanelNote data-testid="mission-deadline-note">{t("deadlineNote")}</PanelNote>
      : null}
      {lacksPlaces ?
        <PanelNote data-testid="mission-full-note">
          {t.rich("fullNote", {
            edit: (chunks) => (
              <Link href={`/missions/${mission.id}/edit`} className="link">
                {chunks}
              </Link>
            ),
          })}
        </PanelNote>
      : null}
      {applications.length === 0 ?
        <PanelNote>{t("noApplicants")}</PanelNote>
      : <Rows bare>
          {applications.map((application) => (
            <ApplicantRow key={application.id} mission={mission} application={application} />
          ))}
        </Rows>
      }
      {applications.some((one) => one.status === "pending" && countsMissions(one.proofs)) ?
        <PanelNote className="text-meta">{tMissions("proofs.missionsNote")}</PanelNote>
      : null}

      {canDeclineOthers ?
        <div className="inset-rule px-(--gutter) py-3">
          <Button
            size="sm"
            variant="outline"
            className="h-auto min-h-9 max-w-full py-2 text-left leading-snug whitespace-normal"
            data-testid="mission-decline-others"
            onClick={() => ask("decline")}
          >
            {t("declineOthers", { count: waiting })}
          </Button>
        </div>
      : null}
      {!closed ?
        <div className="inset-rule flex flex-wrap items-center gap-2 px-(--gutter) py-3">
          {canPost && !mission.hidden ?
            <Button size="sm" variant="outline" asChild>
              <Link href={copyHref} data-testid="mission-copy">
                {t("copy")}
              </Link>
            </Button>
          : null}
          {mission.status === "in_progress" ?
            <Button
              size="sm"
              variant="quiet"
              disabled={setStatus.pending}
              data-testid="mission-reopen"
              onClick={() => setStatus.run("open")}
            >
              {t("reopen")}
            </Button>
          : null}
          <Button
            size="sm"
            variant="quiet"
            disabled={setStatus.pending}
            data-testid="mission-cancel"
            onClick={() => ask("cancel")}
          >
            {t("cancelMission")}
          </Button>
          {!hasParticipant ?
            <Button
              size="sm"
              variant="quietDanger"
              data-testid="mission-delete"
              onClick={() => ask("delete")}
            >
              {t("delete")}
            </Button>
          : null}
        </div>
      : null}
      <MissionEndDialog
        ending={ending}
        open={asking}
        mission={mission}
        applications={applications}
        pending={end.pending}
        error={end.error}
        onClose={() => setAsking(false)}
        onConfirm={(how, declineWaiting) => end.run(how, declineWaiting)}
      />
      {setStatus.error ?
        <div className="px-(--gutter) pb-5">
          <ErrorLine message={setStatus.error} />
        </div>
      : null}
    </Panel>
  );
}

/** The applicant's side: status, deliverable link once accepted, withdraw. */
function MyApplicationRow({
  mission,
  application,
}: {
  mission: Mission;
  application: MissionApplication;
}) {
  const t = useTranslations("missions.board");
  const tMissions = useTranslations("missions");
  const [deliverable, setDeliverable] = useState(application.deliverableUrl ?? "");
  const save = useAction((url: string | null) =>
    updateApplication(mission.id, application.id, { deliverableUrl: url }),
  );
  const withdraw = useAction(() => withdrawMyApplication(mission.id));
  const canWithdraw =
    !application.validation &&
    (application.status === "pending" || application.status === "accepted");
  const accepted = application.status === "accepted";
  const canDeliver = accepted && !application.validation;
  /** The badge alone would still read "Accepted". */
  const endedNote =
    application.validation || (!accepted && application.status !== "pending") ? null
    : mission.status === "cancelled" ?
      !accepted ? t("cancelledNote")
      : t(application.deliverableUrl ? "cancelledDelivered" : "cancelledParticipant", {
          author: mission.author.displayName,
        })
    : mission.status === "completed" && accepted ?
      t("completedParticipant", { author: mission.author.displayName })
    : null;

  return (
    <Row
      data-testid="my-application-card"
      node={<Node on={application.status === "accepted"} />}
      head={
        <RowTitle as="h3">
          <Link href={`/missions/${mission.id}`}>{typesetTitle(mission.title)}</Link>
        </RowTitle>
      }
      status={<ApplicationState mission={mission} application={application} />}
      footer={
        <RowFooter
          meta={
            <>
              <span>{tMissions(`kind.${mission.kind}`)}</span>
              <span>{t("by", { author: mission.author.displayName })}</span>
              {!canDeliver && application.deliverableUrl ?
                <DeliverableLink href={application.deliverableUrl} />
              : null}
              <ProofLink application={application} />
            </>
          }
        >
          {canWithdraw ?
            <Button
              size="sm"
              variant="quiet"
              disabled={withdraw.pending}
              onClick={() => {
                if (!accepted || window.confirm(tMissions("leaveConfirm"))) withdraw.run();
              }}
            >
              {accepted ? tMissions("leaveMission") : tMissions("withdrawApplication")}
            </Button>
          : null}
          {accepted ?
            <StartConversationButton
              recipientId={mission.author.id}
              recipientName={mission.author.displayName}
              label={t("writeTo", { name: mission.author.displayName })}
              quiet
            />
          : null}
        </RowFooter>
      }
    >
      {application.validation?.comment ?
        <RowText>{t("commentQuote", { comment: application.validation.comment })}</RowText>
      : null}
      {endedNote ? <RowText data-testid="my-application-ended">{endedNote}</RowText> : null}
      {canDeliver ?
        <form
          className="mt-3.5 flex max-w-[38rem] flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            save.run(deliverable.trim() || null);
          }}
        >
          <Input
            type="url"
            className="min-w-[14rem] flex-1"
            value={deliverable}
            placeholder={t("deliverablePlaceholder")}
            aria-label={t("deliverableLabel")}
            onChange={(event) => setDeliverable(event.target.value)}
          />
          <Button type="submit" variant="outline" disabled={save.pending}>
            {t("saveDeliverable")}
          </Button>
        </form>
      : null}
      <ErrorLine message={save.error ?? withdraw.error} />
    </Row>
  );
}

/** For the author alone: whether applicants read their answer time, and what is missing. */
function AnswerTimesNote({ answers }: { answers: MissionAnswerTimes }) {
  const t = useTranslations("missions.board.answers");
  const { received, answered, days = 0, shown, toAnswer } = answers;
  if (received === 0) return null;
  return (
    <p className="m-0 max-w-[38rem] text-sm text-copy" data-testid="mission-answer-times">
      {shown ? t("shown", { count: days })
      : received < 5 ? t("few", { count: received })
      : toAnswer ? t("missing", { answered, received, count: toAnswer })
      : t("slow", { count: days })}
    </p>
  );
}

type Props = {
  authored: MyMissionsResponse["items"] | null;
  /** Absent for a moment when the API is older than the site. */
  answers?: MissionAnswerTimes;
  applications: MyMissionApplicationsResponse["items"] | null;
  /** The ones the viewer can still accept (slice 11). */
  invitations?: MyMissionInvitationsResponse["items"];
  /** Null when the role could not be loaded: no button, and no reason given. */
  canPost: boolean | null;
};

/**
 * What waits for the author comes first when the page opens, then nothing moves:
 * a mission must not jump away under the pointer as soon as it is answered.
 */
function useSteadyOrder(entries: Props["authored"]): Props["authored"] {
  const [places] = useState(
    () => new Map(entries?.map((entry, index) => [entry.mission.id, index])),
  );
  if (!entries) return null;
  // A mission posted since then goes first.
  const place = (entry: (typeof entries)[number]) => places.get(entry.mission.id) ?? -1;
  return [...entries].sort((a, b) => place(a) - place(b));
}

export function MissionBoard({
  authored: latest,
  answers,
  applications,
  invitations = [],
  canPost,
}: Props) {
  const authored = useSteadyOrder(latest);
  const t = useTranslations("missions.board");
  const tMissions = useTranslations("missions");

  return (
    <Page>
      <PageHeader
        title={t("title")}
        description={
          // Not among the actions: a third one breaks the title in two.
          <>
            {t("description")}{" "}
            {canPost === false ?
              <>
                <span data-testid="missions-who-can-post">{tMissions("whoCanPost")}</span>{" "}
              </>
            : null}
            <span className="inline-flex align-middle">
              <PushToggle />
            </span>
          </>
        }
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href="/missions">{t("browse")}</Link>
            </Button>
            {canPost ?
              <Button asChild>
                <Link href="/missions/new">{tMissions("newCta")}</Link>
              </Button>
            : null}
          </>
        }
      />

      {invitations.length > 0 ?
        <Panel title={t("invitationsTitle")} data-testid="mission-invitations">
          <Rows bare>
            {invitations.map(({ mission }) => {
              const place = missionPlace(tMissions, mission);
              return (
                <li key={mission.id}>
                  <Row
                    data-testid="mission-invitation-row"
                    node={<Node />}
                    head={
                      <RowTitle as="h3">
                        <Link href={`/missions/${mission.id}`}>{typesetTitle(mission.title)}</Link>
                      </RowTitle>
                    }
                    footer={
                      <div className="flex flex-col gap-3">
                        <RowMeta className="facts gap-x-0">
                          <span>{tMissions(`kind.${mission.kind}`)}</span>
                          <span>{t("by", { author: mission.author.displayName })}</span>
                          {place ? <span>{place}</span> : null}
                        </RowMeta>
                        <MissionInvitationAnswer missionId={mission.id} />
                      </div>
                    }
                  />
                </li>
              );
            })}
          </Rows>
        </Panel>
      : null}

      {canPost || (authored && authored.length > 0) ?
        <section aria-labelledby="board-authored" className="flex flex-col gap-4">
          <SectionHeader id="board-authored" title={t("authoredTitle")} />
          {answers ? <AnswerTimesNote answers={answers} /> : null}
          {authored === null ?
            <ErrorLine message={t("loadError")} />
          : authored.length === 0 ?
            <p className="m-0 text-sm text-muted-foreground">{t("authoredEmpty")}</p>
          : authored.map((entry) => (
              <AuthoredMissionCard
                key={entry.mission.id}
                mission={entry.mission}
                applications={entry.applications}
                canPost={canPost === true}
              />
            ))
          }
        </section>
      : null}

      {applications?.some((entry) => entry.application.unseen) ?
        <MissionAnswersSeen />
      : null}
      <Panel
        title={t("applicationsTitle")}
        empty={applications?.length === 0 ? t("applicationsEmpty") : undefined}
      >
        {applications === null ?
          <div className="px-(--gutter) pt-2 pb-5">
            <ErrorLine message={t("loadError")} />
          </div>
        : <Rows bare>
            {applications.map((entry) => (
              <li key={entry.application.id}>
                <MyApplicationRow mission={entry.mission} application={entry.application} />
              </li>
            ))}
          </Rows>
        }
      </Panel>
    </Page>
  );
}
