import { getTranslations } from "next-intl/server";

import { Card, CardContent } from "@allaboard/ui/components/card";
import { EmptyState } from "@allaboard/ui/components/empty-state";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import { HelpRequestEditForm } from "@/components/features/help-request-edit-form";
import { Link } from "@/i18n/navigation";
import { fetchHelpRequest } from "@/lib/api-server";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ locale: string; id: string }>;
};

export default async function EditHelpRequestPage({ params }: PageProps) {
  const { id } = await params;
  const t = await getTranslations("helpRequest");
  const result = await fetchHelpRequest(id);

  if (!result.ok) {
    return (
      <Page>
        <EmptyState
          data-testid="help-edit-not-found"
          title={t("notFoundTitle")}
          description={t("notFoundDescription", { id })}
          action={
            <Link href="/" className="link">
              {t("editBackToFeed")}
            </Link>
          }
        />
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader
        back={
          <Link href={`/requests/${id}`}>
            {t("editBackToDetail")}
          </Link>
        }
        title={t("editTitle")}
        description={t("editDescription")}
      />
      <Card>
        <CardContent>
          <HelpRequestEditForm requestId={id} initialItem={result.data.item} />
        </CardContent>
      </Card>
    </Page>
  );
}
