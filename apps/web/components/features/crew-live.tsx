"use client";

import { useEffect, useState, type ReactNode } from "react";

import { useRouter } from "@/i18n/navigation";
import { markConnectionAnswersSeen } from "@/lib/connection-client";
import { subscribeInboxChannel } from "@/lib/inbox-channel";

/** Keeps `/crew` up to date, and takes the acceptances on screen off the sidebar count. */
export function CrewLive({ unseen }: { unseen: boolean }) {
  const router = useRouter();

  useEffect(() => subscribeInboxChannel(() => router.refresh()), [router]);

  useEffect(() => {
    if (!unseen) return;
    markConnectionAnswersSeen()
      .then(() => router.refresh())
      .catch(() => {
        /* counted until the next visit */
      });
  }, [router, unseen]);

  return null;
}

/** Stays until the page is left, although the acceptance was marked as seen. */
export function CrewUnseen({ unseen, children }: { unseen: boolean; children: ReactNode }) {
  const [shown] = useState(unseen);
  return shown ? children : null;
}
