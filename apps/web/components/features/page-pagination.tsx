import type { ReactNode } from "react";

import { Button } from "@allaboard/ui/components/button";

import { Link } from "@/i18n/navigation";

type Props = {
  ariaLabel: string;
  testId?: string;
  /** "Page 2 of 5" and the like, between or before the links. */
  summary: ReactNode;
  previous: { label: string; href?: string };
  next: { label: string; href?: string };
};

function PageLink({ label, href }: { label: string; href?: string }) {
  if (!href) {
    return (
      <Button variant="outline" size="sm" disabled>
        {label}
      </Button>
    );
  }
  return (
    <Button variant="outline" size="sm" asChild>
      <Link href={href}>{label}</Link>
    </Button>
  );
}

/** Previous / next, shared by every paginated list. A missing `href` disables the link. */
export function PagePagination({ ariaLabel, testId, summary, previous, next }: Props) {
  return (
    <nav
      className="mt-5 flex flex-wrap items-center justify-between gap-3"
      aria-label={ariaLabel}
      data-testid={testId}
    >
      <p className="m-0 text-sm text-muted-foreground">{summary}</p>
      <div className="flex flex-wrap gap-2">
        <PageLink {...previous} />
        <PageLink {...next} />
      </div>
    </nav>
  );
}
