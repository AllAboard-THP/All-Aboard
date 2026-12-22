import type { AppLocale } from "@/i18n/routing";
import { APP_TIME_ZONE } from "@/lib/app-time-zone";

const localeToBcp47: Record<AppLocale, string> = {
  fr: "fr-FR",
  en: "en-US",
};

export function formatDateTime(iso: string, locale: AppLocale): string {
  return new Date(iso).toLocaleString(localeToBcp47[locale], {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: APP_TIME_ZONE,
  });
}

/** Date only, e.g. for mission start and end. */
export function formatDate(iso: string, locale: AppLocale): string {
  return new Date(iso).toLocaleDateString(localeToBcp47[locale], {
    dateStyle: "medium",
    timeZone: APP_TIME_ZONE,
  });
}
