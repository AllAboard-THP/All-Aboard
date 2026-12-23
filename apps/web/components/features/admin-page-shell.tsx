import type { ReactNode } from "react";

import { Page, PageHeader } from "@allaboard/ui/components/page-header";

import { AdminSubNav } from "@/components/features/admin-sub-nav";

type Props = {
  title: ReactNode;
  description?: ReactNode;
  /** A table needs the whole width. */
  wide?: boolean;
  children: ReactNode;
  testId?: string;
};

export function AdminPageShell({ title, description, wide = false, children, testId }: Props) {
  return (
    <Page width={wide ? "wide" : "reading"} data-testid={testId}>
      <PageHeader title={title} description={description}>
        <AdminSubNav />
      </PageHeader>
      {children}
    </Page>
  );
}
