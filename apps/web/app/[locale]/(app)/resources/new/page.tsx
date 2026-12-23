import { getTranslations } from "next-intl/server";

import { Card, CardContent } from "@allaboard/ui/components/card";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import { ResourceForm } from "@/components/features/resource-form";
import { Link } from "@/i18n/navigation";
import { fetchSubjects } from "@/lib/api-server";

export const dynamic = "force-dynamic";

export default async function NewResourcePage() {
  const t = await getTranslations("resources");
  const subjectsResult = await fetchSubjects();

  return (
    <Page>
      <PageHeader
        back={
          <Link href="/resources">
            {t("backToList")}
          </Link>
        }
        title={t("newTitle")}
        description={t("newDescription")}
      />
      <Card>
        <CardContent>
          <ResourceForm
            mode="create"
            subjects={subjectsResult.ok ? subjectsResult.data.items : []}
          />
        </CardContent>
      </Card>
    </Page>
  );
}
