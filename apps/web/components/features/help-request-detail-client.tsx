"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AuthMeResponse,
  CreateResponseBody,
  CreateResponseResponse,
  HelpRequestDetailResponse,
  Response,
  UpdateResponseBody,
} from "@allaboard/types";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";
import { Badge } from "@allaboard/ui/components/badge";
import { Button } from "@allaboard/ui/components/button";
import { Card, CardContent } from "@allaboard/ui/components/card";
import { EmptyState } from "@allaboard/ui/components/empty-state";
import { NativeCheck } from "@allaboard/ui/components/native-check";
import { SectionHeader } from "@allaboard/ui/components/page-header";
import { Node } from "@allaboard/ui/components/rows";
import { MemberText } from "@allaboard/ui/patterns/member-text";
import { PostCardCodeBlock } from "@allaboard/ui/patterns/post-card";
import {
  authorDisplayLabel,
  AuthorName,
  readableAuthor,
  resolveAuthorProfileHref,
} from "@/components/features/author-profile-link";
import { HelperRecognition, HelpfulReplyButton } from "@/components/features/helpful-reply";
import { HelperConnection } from "@/components/features/helper-connection";
import {
  createResponseBody,
  EMPTY_RESPONSE_DRAFT,
  ResponseFields,
  responseToDraft,
  updateResponseBody,
} from "@/components/features/response-fields";
import { CERTIFICATIONS_ANCHOR } from "@/lib/certifications-anchor";
import { formatDateTime } from "@/lib/format-datetime";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import {
  deleteResponse,
  updateResponse,
} from "@/lib/help-request-client";
import {
  ApiRequestError,
  mapApiError,
  throwFromApiResponse,
} from "@/lib/map-api-error";
import { REPLY_ANCHOR } from "@/lib/reply-anchor";
type Props = {
  requestId: string;
  initialDetail: HelpRequestDetailResponse;
};

async function fetchAuthMe(): Promise<AuthMeResponse | null> {
  const res = await fetch("/api/auth/me", { credentials: "include" });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`Auth me ${res.status}`);
  return (await res.json()) as AuthMeResponse;
}

async function fetchDetail(
  id: string,
  filterByCertifications: boolean,
): Promise<HelpRequestDetailResponse> {
  const qs = filterByCertifications ? "?filterByCertifications=true" : "";
  const res = await fetch(
    `/api/help-requests/${encodeURIComponent(id)}${qs}`,
    { credentials: "include" },
  );
  if (!res.ok) {
    throw new Error(`Detail ${res.status}`);
  }
  return (await res.json()) as HelpRequestDetailResponse;
}

async function createResponse(input: {
  requestId: string;
  body: CreateResponseBody;
}): Promise<CreateResponseResponse> {
  const createRes = await fetch(
    `/api/help-requests/${encodeURIComponent(input.requestId)}/responses`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify(input.body),
    },
  );
  const createText = await createRes.text();
  if (!createRes.ok) {
    throwFromApiResponse(createRes.status, createText);
  }
  return JSON.parse(createText) as CreateResponseResponse;
}

/** Who replied and when, and whether it helped the author of the request. */
function ResponseHeader({ response, askerName }: { response: Response; askerName: string }) {
  const locale = useLocale() as AppLocale;
  const t = useTranslations("helpRequest");
  const facts = (
    <p className="facts m-0 text-meta text-muted-foreground">
      <span data-testid="response-author">
        <AuthorName item={response} className="link-quiet text-sm font-[600]" />
      </span>
      {response.createdAt ? (
        <time dateTime={response.createdAt} data-testid="response-date">
          {formatDateTime(response.createdAt, locale)}
        </time>
      ) : null}
    </p>
  );
  if (!response.helpful) return facts;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      {facts}
      <Badge data-testid="response-helpful">{t("helpedAuthor", { name: askerName })}</Badge>
    </div>
  );
}

/** The text of a reply, then the code sent with it. */
function ResponseContent({ response }: { response: Response }) {
  const t = useTranslations("helpRequest");
  return (
    <>
      <MemberText text={response.body} copyLabel={t("copyCode")} />
      {response.codeSnippet?.trim() ? (
        <div data-testid="response-code">
          <PostCardCodeBlock
            language={response.codeLanguage ?? "plaintext"}
            snippet={response.codeSnippet}
            copyLabel={t("copyCode")}
          />
        </div>
      ) : null}
    </>
  );
}

function ResponseItem({
  response,
  requestId,
  currentUserId,
  viewerAskedRequest,
  resolved,
  askerName,
  tags,
  anyHelpful,
  onChosen,
}: {
  response: Response;
  requestId: string;
  currentUserId: string | undefined;
  /** Who wrote the request. */
  askerName: string;
  tags: string[];
  /** The author already chose a reply, this one or another. */
  anyHelpful: boolean;
  onChosen: (responseId: string) => void;
  /** The viewer wrote the request, so they can give repliers a +1 (ADR 0009 §4). */
  viewerAskedRequest: boolean;
  /** The help worked: the moment to stay in touch (connections.md, slice 4). */
  resolved: boolean;
}) {
  const queryClient = useQueryClient();
  const t = useTranslations("helpRequest");
  const tErrors = useTranslations("errors");
  const tCommon = useTranslations("common");
  const tCertifications = useTranslations("profile.public.certifications");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => responseToDraft(response));
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isAuthor = Boolean(currentUserId) && currentUserId === response.authorId;

  const updateMutation = useMutation({
    mutationFn: (body: UpdateResponseBody) =>
      updateResponse(requestId, response.id, body),
    onSuccess: async () => {
      setEditing(false);
      await queryClient.invalidateQueries({ queryKey: ["help-request", requestId] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteResponse(requestId, response.id),
    onSuccess: async () => {
      setConfirmDelete(false);
      await queryClient.invalidateQueries({ queryKey: ["help-request", requestId] });
    },
  });

  const mutationError =
    updateMutation.error instanceof ApiRequestError
      ? tErrors(
          mapApiError({
            status: updateMutation.error.status,
            body: { error: updateMutation.error.code },
          }),
        )
      : deleteMutation.error instanceof ApiRequestError
        ? tErrors(
            mapApiError({
              status: deleteMutation.error.status,
              body: { error: deleteMutation.error.code },
            }),
          )
        : null;

  if (!isAuthor) {
    return (
      <Card className={response.helpful ? "surface-card--arrival" : undefined}>
        <CardContent className="grid grid-cols-1 gap-3">
          <ResponseHeader response={response} askerName={askerName} />
          <ResponseContent response={response} />
          {viewerAskedRequest ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <HelpfulReplyButton
                requestId={requestId}
                response={response}
                chosen={anyHelpful}
                onChosen={() => onChosen(response.id)}
              />
              {/* A long name goes on a second line on a phone. */}
              {response.authorProfileId && !response.helpful ? (
                <Button
                  variant="quiet"
                  size="sm"
                  className="max-w-full shrink text-left leading-snug whitespace-normal not-first:ml-0"
                  asChild
                >
                  <Link
                    href={`${resolveAuthorProfileHref(
                      response.authorId,
                      response.authorProfileId,
                    )}#${CERTIFICATIONS_ANCHOR}`}
                    data-testid="response-give-certification"
                  >
                    {tCertifications("give", { name: authorDisplayLabel(response) })}
                  </Link>
                </Button>
              ) : null}
              {resolved && response.authorProfileId ? (
                <HelperConnection
                  member={{ id: response.authorProfileId, name: authorDisplayLabel(response) }}
                />
              ) : null}
            </div>
          ) : null}
          {viewerAskedRequest && response.helpful && response.authorProfileId ? (
            <HelperRecognition
              member={{ id: response.authorProfileId, name: authorDisplayLabel(response) }}
              tags={tags}
            />
          ) : null}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card
      className={response.helpful ? "surface-card--arrival" : undefined}
      data-testid="response-item-owned"
    >
      <CardContent className="grid grid-cols-1 gap-3">
        {editing ? (
          <>
            <ResponseFields
              id={`response-edit-${response.id}`}
              draft={draft}
              onChange={setDraft}
              bodyTestId="response-edit-textarea"
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                disabled={updateMutation.isPending || !draft.body.trim()}
                onClick={() => updateMutation.mutate(updateResponseBody(response, draft))}
                data-testid="response-save-button"
              >
                {updateMutation.isPending ? tCommon("sending") : t("responseSave")}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={updateMutation.isPending}
                onClick={() => setEditing(false)}
              >
                {t("editCancel")}
              </Button>
            </div>
          </>
        ) : (
          <>
            <ResponseHeader response={response} askerName={askerName} />
            <ResponseContent response={response} />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={deleteMutation.isPending}
                onClick={() => {
                  setDraft(responseToDraft(response));
                  setEditing(true);
                }}
                data-testid="response-edit-button"
              >
                {t("responseEdit")}
              </Button>
              {!confirmDelete ? (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={deleteMutation.isPending}
                  onClick={() => setConfirmDelete(true)}
                  data-testid="response-delete-button"
                >
                  {t("responseDelete")}
                </Button>
              ) : (
                <div
                  className="flex flex-wrap items-center gap-2"
                  data-testid="response-delete-confirm"
                >
                  <span className="text-sm text-foreground">
                    {t("responseDeleteConfirm")}
                  </span>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={deleteMutation.isPending}
                    onClick={() => deleteMutation.mutate()}
                    data-testid="response-delete-confirm-button"
                  >
                    {deleteMutation.isPending
                      ? tCommon("updating")
                      : t("responseDelete")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={deleteMutation.isPending}
                    onClick={() => setConfirmDelete(false)}
                  >
                    {t("editCancel")}
                  </Button>
                </div>
              )}
            </div>
          </>
        )}
        {mutationError ? (
          <p className="m-0 text-sm text-destructive">{mutationError}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function HelpRequestDetailClient({ requestId, initialDetail }: Props) {
  const t = useTranslations("helpRequest");
  const tForm = useTranslations("helpForm");
  const tErrors = useTranslations("errors");
  const tCommon = useTranslations("common");
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(EMPTY_RESPONSE_DRAFT);
  const [filterByCertifications, setFilterByCertifications] = useState(false);

  const authQuery = useQuery({
    queryKey: ["auth-me"],
    queryFn: fetchAuthMe,
    staleTime: 60_000,
  });

  const isMentor = authQuery.data?.role === "mentor";
  const isAuthenticated = Boolean(authQuery.data);
  const viewerAskedRequest =
    Boolean(authQuery.data?.userId) &&
    authQuery.data?.userId === initialDetail.item.authorProfileId;
  const loginHref = `/login?returnTo=${encodeURIComponent(`/requests/${requestId}`)}`;

  useEffect(() => {
    if (isMentor) {
      setFilterByCertifications(true);
    }
  }, [isMentor]);

  const q = useQuery({
    queryKey: ["help-request", requestId, filterByCertifications],
    queryFn: () => fetchDetail(requestId, filterByCertifications),
    initialData: filterByCertifications ? undefined : initialDetail,
    staleTime: 60_000,
  });

  const mutation = useMutation({
    mutationFn: createResponse,
    onSuccess: async () => {
      setDraft(EMPTY_RESPONSE_DRAFT);
      await queryClient.invalidateQueries({ queryKey: ["help-request", requestId] });
    },
  });

  const detail = q.data ?? initialDetail;
  // The reply that helped goes first, the others keep their order.
  const all = detail.responses ?? [];
  const responses = [...all.filter((r) => r.helpful), ...all.filter((r) => !r.helpful)];
  const helpfulId = all.find((r) => r.helpful)?.id;

  // The reply just chosen moves to the top: the reader goes with it.
  const justChosen = useRef<string | null>(null);
  useEffect(() => {
    if (!helpfulId || justChosen.current !== helpfulId) return;
    justChosen.current = null;
    const item = document.getElementById(`reply-${helpfulId}`);
    item?.focus({ preventScroll: true });
    item?.scrollIntoView?.({ block: "nearest" });
  }, [helpfulId]);
  const hiddenCount =
    detail.certificationFilter &&
    detail.certificationFilter.totalCount > detail.certificationFilter.visibleCount
      ? detail.certificationFilter.totalCount -
        detail.certificationFilter.visibleCount
      : 0;

  function submit() {
    if (!isAuthenticated) return;
    mutation.mutate({ requestId, body: createResponseBody(draft) });
  }

  const errorMessage =
    mutation.error instanceof ApiRequestError
      ? tErrors(
          mapApiError({
            status: mutation.error.status,
            body: { error: mutation.error.code },
          }),
        )
      : null;

  return (
    <>
      {isMentor ? (
        <div
          className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-4 py-3"
          data-testid="mentor-cert-filter-panel"
        >
          <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
            <NativeCheck
              checked={filterByCertifications}
              onChange={(e) => setFilterByCertifications(e.target.checked)}
              data-testid="mentor-cert-filter-toggle"
            />
            {t("certFilter")}
          </label>
          {filterByCertifications && hiddenCount > 0 ? (
            <p
              className="m-0 text-sm text-muted-foreground"
              data-testid="mentor-cert-filter-hidden-count"
            >
              {t("certHidden", { count: hiddenCount })}
            </p>
          ) : null}
        </div>
      ) : null}

      {q.isFetching && !q.isPending ? (
        <p
          className="m-0 text-sm text-muted-foreground"
          data-testid="help-request-refetching"
        >
          {tCommon("updating")}
        </p>
      ) : null}

      <section aria-label={t("responsesSection")} className="flex flex-col gap-4">
        <SectionHeader title={t("responsesSection")} />
        {responses.length === 0 ? (
          <EmptyState
            data-testid="responses-empty"
            title={t("responsesEmptyTitle")}
            description={t("responsesEmptyDescription")}
          />
        ) : (
          <ul
            className="node-rail m-0 list-none p-0"
            data-testid="responses-list"
          >
            {responses.map((r) => (
              <li
                key={r.id}
                id={`reply-${r.id}`}
                tabIndex={-1}
                className="scroll-mt-28 outline-none"
                data-testid="response-item"
              >
                <Node on={Boolean(r.helpful)} />
                <ResponseItem
                  response={r}
                  requestId={requestId}
                  currentUserId={authQuery.data?.userId}
                  viewerAskedRequest={viewerAskedRequest}
                  resolved={detail.item.status === "resolved"}
                  askerName={readableAuthor(detail.item) ?? t("helpedAuthorUnknown")}
                  tags={detail.item.tags ?? []}
                  anyHelpful={Boolean(helpfulId)}
                  onChosen={(id) => {
                    justChosen.current = id;
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        id={REPLY_ANCHOR}
        aria-label={t("replySection")}
        className="flex scroll-mt-28 flex-col gap-4"
      >
        <SectionHeader title={t("replySection")} />
        {!isAuthenticated && !authQuery.isPending ? (
          <Alert data-testid="reply-login-required">
            <AlertTitle>{tForm("loginRequiredTitle")}</AlertTitle>
            <AlertDescription>
              {tForm.rich("loginRequiredDescription", {
                link: () => (
                  <Link href={loginHref} className="link">
                    {tForm("loginRequiredLink")}
                  </Link>
                ),
              })}
            </AlertDescription>
          </Alert>
        ) : (
          <Card data-testid="response-form">
            <CardContent className="grid grid-cols-1 gap-4">
              <ResponseFields id="response-body" draft={draft} onChange={setDraft} />
              {errorMessage ? (
                <p className="m-0 text-sm text-destructive">{errorMessage}</p>
              ) : null}
              <Button
                type="button"
                className="justify-self-start"
                disabled={mutation.isPending || !draft.body.trim()}
                onClick={() => submit()}
              >
                {mutation.isPending ? tCommon("sending") : t("replySubmit")}
              </Button>
            </CardContent>
          </Card>
        )}
      </section>
    </>
  );
}
