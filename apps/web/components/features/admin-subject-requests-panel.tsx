"use client";

import type { AdminSubjectRequestItem } from "@allaboard/types";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@allaboard/ui/components/button";
import { ChoiceRow } from "@allaboard/ui/components/choice-row";
import { EmptyState } from "@allaboard/ui/components/empty-state";
import { Node, Row, RowFooter, Rows, RowText, RowTitle } from "@allaboard/ui/components/rows";

import { AdminSubjectRequestActions } from "@/components/features/admin-subject-request-actions";
import type { AppLocale } from "@/i18n/routing";
import { formatShortDateTime } from "@/lib/format-datetime";

type TabKey = "pending" | "approved" | "rejected";

type Props = {
  pending: AdminSubjectRequestItem[];
  approved: AdminSubjectRequestItem[];
  rejected: AdminSubjectRequestItem[];
};

const TABS: TabKey[] = ["pending", "approved", "rejected"];

export function AdminSubjectRequestsPanel({
  pending,
  approved,
  rejected,
}: Props) {
  const t = useTranslations("admin.subjectRequests");
  const locale = useLocale() as AppLocale;
  const [tab, setTab] = useState<TabKey>("pending");

  const buckets: Record<TabKey, AdminSubjectRequestItem[]> = {
    pending,
    approved,
    rejected,
  };
  const items = buckets[tab];

  const tabLabels: Record<TabKey, string> = {
    pending: t("tabPending"),
    approved: t("tabApproved"),
    rejected: t("tabRejected"),
  };

  const tabCounts: Record<TabKey, number> = {
    pending: pending.length,
    approved: approved.length,
    rejected: rejected.length,
  };

  return (
    <>
      <ChoiceRow
        className="gap-x-6"
        role="tablist"
        aria-label={t("title")}
        data-testid="admin-subject-requests-tabs"
      >
        {TABS.map((key) => (
          <Button
            key={key}
            type="button"
            size="sm"
            variant="choiceText"
            role="tab"
            aria-selected={tab === key}
            data-testid={`admin-subject-tab-${key}`}
            onClick={() => setTab(key)}
          >
            {tabCounts[key] > 0 ? `${tabLabels[key]}\u00a0${tabCounts[key]}` : tabLabels[key]}
          </Button>
        ))}
      </ChoiceRow>

      {items.length > 0 ? (
        <Rows data-testid="admin-subject-requests-list">
          {items.map((item) => (
            <li key={item.id}>
              <Row
                data-testid="admin-subject-request-row"
                node={<Node on={tab === "approved"} />}
                head={<RowTitle as="p">{item.name}</RowTitle>}
                footer={
                  <RowFooter
                    meta={
                      <>
                        <span>
                          {t("author", {
                            name: item.authorDisplayName ?? item.authorEmail ?? item.authorId,
                          })}
                        </span>
                        <span>{formatShortDateTime(item.createdAt, locale)}</span>
                      </>
                    }
                  >
                    {item.status === "pending" ? (
                      <AdminSubjectRequestActions
                        requestId={item.id}
                        currentStatus={item.status}
                      />
                    ) : null}
                  </RowFooter>
                }
              >
                {item.description ? <RowText>{item.description}</RowText> : null}
              </Row>
            </li>
          ))}
        </Rows>
      ) : (
        <EmptyState data-testid="admin-subject-requests-list" title={t("empty")} />
      )}
    </>
  );
}
