"use client";

import { useState } from "react";
import { ArrowRight, GraduationCap, Search } from "lucide-react";

import { Avatar, AvatarFallback } from "../components/avatar";
import { Button } from "../components/button";
import { Input } from "../components/input";
import { PageHeader } from "../components/page-header";
import {
  legacyLabelsFr,
  type LegacyLabels,
} from "../i18n/legacy-labels";
import { cn } from "@allaboard/ui/lib/utils";
import {
  legacyResources,
  type LegacyResource,
} from "./fixtures/legacy-resources";
import { legacySubjects } from "./fixtures/legacy-subjects";
import { SubjectTag } from "./legacy-ui";
import { legacyDemoToast } from "./legacy-story-feedback";

export function SearchBar({
  placeholder,
  buttonLabel,
  defaultValue = "",
  className,
}: {
  placeholder: string;
  buttonLabel: string;
  defaultValue?: string;
  className?: string;
}) {
  const [value, setValue] = useState(defaultValue);

  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && value.trim()) {
            legacyDemoToast(buttonLabel);
          }
        }}
        placeholder={placeholder}
        className="h-12 pr-28 pl-10"
      />
      <div className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-2">
        <Button
          type="button"
          size="xs"
          variant="secondary"
          onClick={() => {
            if (value.trim()) {
              legacyDemoToast(buttonLabel);
            }
          }}
        >
          {buttonLabel}
        </Button>
      </div>
    </div>
  );
}

export function ResourceCard({
  resource,
  className,
}: {
  resource: LegacyResource;
  className?: string;
}) {
  const subject = legacySubjects.find((s) => s.slug === resource.subjectSlug);

  return (
    <button
      type="button"
      className={cn(
        "surface-card surface-link w-full cursor-pointer p-6 text-left",
        className,
      )}
      onClick={() => legacyDemoToast(resource.title)}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h2 className="mb-1 text-subheading transition-colors hover:text-primary">
            {resource.title}
          </h2>
          <p className="line-clamp-2 text-sm text-muted-foreground">
            {resource.excerpt}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1 text-xs">
              <Avatar className="size-4">
                <AvatarFallback className="text-[8px]">
                  {resource.authorInitials}
                </AvatarFallback>
              </Avatar>
              <span className="font-medium text-primary">
                {resource.authorName}
              </span>
              <GraduationCap className="size-3 text-arrival-soft" />
            </span>
            {subject ? (
              <SubjectTag
                name={subject.name}
                accentColor={subject.accentColor}
                icon={subject.icon}
              />
            ) : null}
            {resource.tags.map((tag) => (
              <span
                key={tag}
                className="text-meta text-muted-foreground"
              >
                #{tag}
              </span>
            ))}
            <span className="ml-auto text-xs text-muted-foreground">
              {resource.timeAgo}
            </span>
          </div>
        </div>
        <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-colors hover:text-primary" />
      </div>
    </button>
  );
}

export function ResourceCardList({
  resources = legacyResources,
  className,
}: {
  resources?: LegacyResource[];
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-4", className)}>
      {resources.map((resource) => (
        <ResourceCard key={resource.id} resource={resource} />
      ))}
    </div>
  );
}

export function ResourcesPageHeader({
  labels = legacyLabelsFr,
}: {
  labels?: LegacyLabels;
}) {
  return (
    <PageHeader
      title={labels.resources.title}
      description={labels.resources.subtitle}
      actions={
        <Button onClick={() => legacyDemoToast(labels.resources.publishCta)}>
          {labels.resources.publishCta}
        </Button>
      }
    />
  );
}
