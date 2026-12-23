import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";

import { Card, CardContent } from "@allaboard/ui/components/card";
import { EmptyState } from "@allaboard/ui/components/empty-state";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import { ResourceForm } from "@/components/features/resource-form";
import { Link } from "@/i18n/navigation";
import { fetchResource, fetchSubjects } from "@/lib/api-server";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ locale: string; id: string }>;
};

export default async function EditResourcePage({ params }: PageProps) {
  const { id } = await params;
  const t = await getTranslations("resources");
  const cookieStore = await cookies();
  const token = cookieStore.get("access_token")?.value;

  const [resourceResult, subjectsResult] = await Promise.all([
    fetchResource(id, token),
    fetchSubjects(),
  ]);

  if (!resourceResult.ok) {
    return (
      <Page>
        <EmptyState
          data-testid="resource-edit-not-found"
          title={t("notFoundTitle")}
          description={t("notFoundDescription", { id })}
          action={
            <Link href="/resources" className="link">
              {t("backToList")}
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
          <Link href={`/resources/${id}`}>
            {t("editBackToDetail")}
          </Link>
        }
        title={t("editTitle")}
        description={t("editDescription")}
      />
      <Card>
        <CardContent>
          <ResourceForm
            mode="edit"
            resourceId={id}
            initialItem={resourceResult.data.item}
            subjects={subjectsResult.ok ? subjectsResult.data.items : []}
          />
        </CardContent>
      </Card>
    </Page>
  );
}
