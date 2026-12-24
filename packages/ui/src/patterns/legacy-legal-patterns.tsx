"use client";

import {
  legacyLabelsFr,
  type LegacyLabels,
} from "../i18n/legacy-labels";
import { cn } from "@allaboard/ui/lib/utils";
import {
  type LegalPageContent,
  type LegalSection,
} from "./fixtures/legacy-legal-content";

function LegalSectionBlock({ section }: { section: LegalSection }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-heading m-0 text-foreground">{section.title}</h2>
      {section.paragraphs.map((paragraph) => (
        <p key={paragraph} className="m-0 leading-relaxed text-copy">
          {paragraph}
        </p>
      ))}
      {section.listItems ? (
        <ul className="m-0 list-disc space-y-2 pl-5 leading-relaxed text-copy marker:text-arrival-soft">
          {section.listItems.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

export function LegalPageLayout({
  content,
  labels = legacyLabelsFr,
  className,
}: {
  content: LegalPageContent;
  labels?: LegacyLabels;
  className?: string;
}) {
  return (
    <article
      data-slot="legal"
      className={cn(
        "chapter-rule w-full max-w-[46rem] space-y-9 pt-7 max-sm:pt-0",
        className,
      )}
    >
      <header>
        <h1 className="text-title honey-title m-0">{content.title}</h1>
        <p className="mt-3 mb-0 text-sm text-muted-foreground">
          {labels.legal.updatedPrefix} {content.updatedAt}
        </p>
      </header>

      <div className="flex flex-col gap-8">
        {content.sections.map((section) => (
          <LegalSectionBlock key={section.title} section={section} />
        ))}
      </div>

      <footer className="flex flex-wrap gap-4 border-t border-border pt-6 text-sm text-muted-foreground">
        <button type="button" className="cursor-pointer transition-colors duration-300 hover:text-primary">
          {labels.legal.back}
        </button>
        <span aria-hidden>·</span>
        <button type="button" className="cursor-pointer transition-colors duration-300 hover:text-primary">
          {labels.legal.privacyLink}
        </button>
        <span aria-hidden>·</span>
        <button type="button" className="cursor-pointer transition-colors duration-300 hover:text-primary">
          {labels.legal.legalLink}
        </button>
      </footer>
    </article>
  );
}
