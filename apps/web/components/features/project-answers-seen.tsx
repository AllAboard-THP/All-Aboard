"use client";

import { useEffect } from "react";

import { useRouter } from "@/i18n/navigation";
import { markProjectAnswersSeen } from "@/lib/project-client";

/** The answers are on screen: takes them off the sidebar count. */
export function ProjectAnswersSeen() {
  const router = useRouter();
  useEffect(() => {
    markProjectAnswersSeen()
      .then(() => router.refresh())
      .catch(() => {
        /* counted until the next visit */
      });
  }, [router]);
  return null;
}
