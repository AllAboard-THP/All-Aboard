import type { ReactNode } from "react";

import { Page, PageHeader } from "@allaboard/ui/components/page-header";

import { AdminSubNav } from "@/components/features/admin-sub-nav";

type Props = {
  title: ReactNode;
  description?: ReactNode;
  /** `wide` for a table, `aside` with `PageColumns` inside. */
  width?: "reading" | "aside" | "wide";
  children: ReactNode;
  testId?: string;
};

export function AdminPageShell({
  title,
  description,
  width = "reading",
  children,
  testId,
}: Props) {
  return (
    <Page width={width} data-testid={testId}>
      <PageHeader title={title} description={description}>
        <AdminSubNav />
      </PageHeader>
      {children}
    </Page>
  );
}
