import type { AdminModerationResponse } from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";
import { Panel, PanelNote } from "@allaboard/ui/components/panel";
import { Node, Row, RowFooter, Rows, RowText, RowTitle } from "@allaboard/ui/components/rows";
import { typesetTitle } from "@allaboard/ui/lib/typeset";

import { AdminModerationActions } from "@/components/features/admin-moderation-actions";
import { AdminPageShell } from "@/components/features/admin-page-shell";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { excerpt } from "@/lib/excerpt";
import { formatShortDateTime } from "@/lib/format-datetime";

type Props = {
  moderation: AdminModerationResponse | null;
  error: string | null;
};

export async function AdminModerationContent({ moderation, error }: Props) {
  const t = await getTranslations("admin.moderation");
  const tAdmin = await getTranslations("admin");
  const locale = (await getLocale()) as AppLocale;

  const helpRequests = moderation?.flaggedHelpRequests ?? [];
  const responses = moderation?.flaggedResponses ?? [];
  const total = helpRequests.length + responses.length;

  return (
    <AdminPageShell
      testId="admin-moderation-page"
      title={t("title")}
      description={t("description", { count: total })}
    >

      {error ? (
        <Alert variant="destructive" data-testid="admin-moderation-error">
          <AlertTitle>{tAdmin("loadErrorTitle")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {moderation ? (
        <>
          <Panel
            title={t("helpRequestsTitle")}
            status={
              helpRequests.length > 0 ?
                tAdmin("waitingCount", { count: helpRequests.length })
              : undefined
            }
            data-testid="admin-flagged-help-requests"
          >
            {helpRequests.length > 0 ? (
              <Rows bare>
                {helpRequests.map((item) => (
                  <li key={item.id}>
                    <Row
                      data-testid="admin-flagged-help-request"
                      node={<Node />}
                      head={
                        <RowTitle as="h3">
                          <Link href={`/requests/${item.id}`}>{typesetTitle(item.title)}</Link>
                        </RowTitle>
                      }
                      footer={
                        <RowFooter meta={<span>{formatShortDateTime(item.createdAt, locale)}</span>}>
                          <AdminModerationActions kind="help-request" itemId={item.id} />
                        </RowFooter>
                      }
                    >
                      {item.body ? (
                        <RowText className="line-clamp-3">{excerpt(item.body)}</RowText>
                      ) : null}
                    </Row>
                  </li>
                ))}
              </Rows>
            ) : (
              <PanelNote>{t("helpRequestsEmpty")}</PanelNote>
            )}
          </Panel>

          <Panel
            title={t("responsesTitle")}
            status={
              responses.length > 0 ? tAdmin("waitingCount", { count: responses.length }) : undefined
            }
            data-testid="admin-flagged-responses"
          >
            {responses.length > 0 ? (
              <Rows bare>
                {responses.map(({ item, helpRequest }) => (
                  <li key={item.id}>
                    <Row
                      data-testid="admin-flagged-response"
                      node={<Node />}
                      head={
                        helpRequest ? (
                          <p className="m-0 mb-1 text-sm text-muted-foreground">
                            {t("responseTo")}{" "}
                            <Link href={`/requests/${helpRequest.id}`} className="link-quiet">
                              {typesetTitle(helpRequest.title)}
                            </Link>
                          </p>
                        ) : undefined
                      }
                      footer={
                        <RowFooter
                          meta={
                            item.createdAt ? (
                              <span>{formatShortDateTime(item.createdAt, locale)}</span>
                            ) : null
                          }
                        >
                          <AdminModerationActions kind="response" itemId={item.id} />
                        </RowFooter>
                      }
                    >
                      <RowText className="mt-0">{excerpt(item.body)}</RowText>
                    </Row>
                  </li>
                ))}
              </Rows>
            ) : (
              <PanelNote>{t("responsesEmpty")}</PanelNote>
            )}
          </Panel>
        </>
      ) : null}
    </AdminPageShell>
  );
}
