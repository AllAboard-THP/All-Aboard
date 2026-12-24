import type { AdminUserSummary } from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";
import { Badge } from "@allaboard/ui/components/badge";
import { DataTable } from "@allaboard/ui/components/data-table";
import { PanelNote } from "@allaboard/ui/components/panel";

import { AdminPageShell } from "@/components/features/admin-page-shell";
import { AdminUserRoleActions } from "@/components/features/admin-user-role-actions";
import type { AppLocale } from "@/i18n/routing";
import { formatDateTime } from "@/lib/format-datetime";
import { roleLabel } from "@/lib/role-label";

type Props = {
  users: AdminUserSummary[] | null;
  error: string | null;
};

export async function AdminUsersContent({ users, error }: Props) {
  const t = await getTranslations("admin.users");
  const tAdmin = await getTranslations("admin");
  const locale = (await getLocale()) as AppLocale;
  const items = users ?? [];

  return (
    <AdminPageShell
      width="wide"
      testId="admin-users-page"
      title={t("title")}
      description={t("description", { count: items.length })}
    >

      {error ? (
        <Alert variant="destructive" data-testid="admin-users-error">
          <AlertTitle>{tAdmin("loadErrorTitle")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="surface-card py-2" data-testid="admin-users-table">
        {items.length > 0 ? (
          <DataTable>
            <thead>
              <tr>
                <th>{t("columnName")}</th>
                <th>{t("columnEmail")}</th>
                <th>{t("columnRole")}</th>
                <th>{t("columnCreatedAt")}</th>
                <th>{t("columnActions")}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((user) => (
                <tr key={user.id} data-testid="admin-user-row">
                  <td>{user.displayName}</td>
                  <td>{user.email}</td>
                  <td>
                    <Badge
                      variant={
                        user.role === "admin" ? "default"
                        : user.role === "mentor" ?
                          "ghost"
                        : "outline"
                      }
                    >
                      {roleLabel(user.role, (key) => t(key))}
                    </Badge>
                  </td>
                  <td>
                    {formatDateTime(user.createdAt, locale)}
                  </td>
                  <td>
                    <AdminUserRoleActions userId={user.id} role={user.role} />
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        ) : (
          <PanelNote>{t("description", { count: 0 })}</PanelNote>
        )}
      </div>
    </AdminPageShell>
  );
}
