import type { AdminSubjectRequestsResponse } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";

import { AdminPageShell } from "@/components/features/admin-page-shell";
import { AdminSubjectRequestsPanel } from "@/components/features/admin-subject-requests-panel";

type Props = {
  subjectRequests: AdminSubjectRequestsResponse | null;
  error: string | null;
};

export async function AdminSubjectRequestsContent({
  subjectRequests,
  error,
}: Props) {
  const t = await getTranslations("admin.subjectRequests");
  const tAdmin = await getTranslations("admin");

  return (
    <AdminPageShell
      testId="admin-subject-requests-page"
      title={t("title")}
      description={t("description")}
    >

      {error ? (
        <Alert
          variant="destructive"
          data-testid="admin-subject-requests-error"
        >
          <AlertTitle>{tAdmin("loadErrorTitle")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {subjectRequests ? (
        <AdminSubjectRequestsPanel
          pending={subjectRequests.pending}
          approved={subjectRequests.approved}
          rejected={subjectRequests.rejected}
        />
      ) : null}
    </AdminPageShell>
  );
}
