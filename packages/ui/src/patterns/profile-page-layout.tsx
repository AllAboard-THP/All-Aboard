"use client";

import type { ReactNode } from "react";

import { cn } from "../lib/utils";

export function ProfilePageLayout({
  eyebrow,
  header,
  stats,
  identity,
  about,
  sidebar,
  activity,
  className,
}: {
  eyebrow?: ReactNode;
  header: ReactNode;
  stats: ReactNode;
  identity?: ReactNode;
  about: ReactNode;
  sidebar: ReactNode;
  activity: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mx-auto w-full max-w-5xl animate-fade-in space-y-6",
        className,
      )}
    >
      {eyebrow ? (
        <div className="text-label m-0 text-muted-foreground">
          {eyebrow}
        </div>
      ) : null}

      {header}
      {stats}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          {about}
          {identity ?? null}
        </div>
        <div className="space-y-6">{sidebar}</div>
      </div>

      {activity}
    </div>
  );
}
