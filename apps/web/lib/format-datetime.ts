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

/** Day of a message, above the first one of that day. */
export function formatDay(iso: string, locale: AppLocale): string {
  return new Date(iso).toLocaleDateString(localeToBcp47[locale], {
    dateStyle: "long",
    timeZone: APP_TIME_ZONE,
  });
}

/** For a narrow list: "23 déc., 13:27" this year, "23 déc. 2025" before. */
export function formatShortDateTime(iso: string, locale: AppLocale, now = new Date()): string {
  const year = (date: Date) =>
    date.toLocaleDateString("en-US", { year: "numeric", timeZone: APP_TIME_ZONE });
  if (year(new Date(iso)) !== year(now)) return formatDate(iso, locale);
  return new Date(iso).toLocaleString(localeToBcp47[locale], {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: APP_TIME_ZONE,
  });
}
