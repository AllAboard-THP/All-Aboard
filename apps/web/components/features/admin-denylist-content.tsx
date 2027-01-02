import type { DenylistPattern } from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";
import { Badge } from "@allaboard/ui/components/badge";
import { Panel, PanelNote } from "@allaboard/ui/components/panel";
import { Node, Row, RowFooter, Rows, RowTitle } from "@allaboard/ui/components/rows";

import { AdminDenylistCreateForm } from "@/components/features/admin-denylist-create-form";
import { AdminDenylistRowActions } from "@/components/features/admin-denylist-row-actions";
import { AdminPageShell } from "@/components/features/admin-page-shell";
import type { AppLocale } from "@/i18n/routing";
import { formatShortDateTime } from "@/lib/format-datetime";

type Props = {
  patterns: DenylistPattern[] | null;
  error: string | null;
};

export async function AdminDenylistContent({ patterns, error }: Props) {
  const t = await getTranslations("admin.denylist");
  const tAdmin = await getTranslations("admin");
  const locale = (await getLocale()) as AppLocale;
  const items = patterns ?? [];

  return (
    <AdminPageShell
      testId="admin-denylist-page"
      title={t("title")}
      description={t("description")}
    >

      {error ? (
        <Alert variant="destructive" data-testid="admin-denylist-error">
          <AlertTitle>{tAdmin("loadErrorTitle")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <Panel title={t("createTitle")} data-testid="admin-denylist-create-card">
        <div className="px-(--gutter) py-6">
          <AdminDenylistCreateForm />
        </div>
      </Panel>

      <Panel title={t("listTitle")} data-testid="admin-denylist-list">
        {items.length > 0 ? (
          <Rows bare>
            {items.map((item) => (
              <li key={item.id}>
                <Row
                  data-testid="admin-denylist-row"
                  node={<Node on={item.active} />}
                  status={
                    <Badge variant={item.active ? "default" : "outline"}>
                      {item.active ? t("active") : t("inactive")}
                    </Badge>
                  }
                  head={<RowTitle as="p">{item.label}</RowTitle>}
                  footer={
                    <RowFooter meta={<span>{formatShortDateTime(item.updatedAt, locale)}</span>}>
                      <AdminDenylistRowActions patternId={item.id} active={item.active} />
                    </RowFooter>
                  }
                >
                  <p className="mt-1 mb-0 font-mono text-sm break-all text-copy">{item.pattern}</p>
                </Row>
              </li>
            ))}
          </Rows>
        ) : (
          <PanelNote>{t("empty")}</PanelNote>
        )}
      </Panel>
    </AdminPageShell>
  );
}
