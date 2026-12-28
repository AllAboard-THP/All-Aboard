import { getRequestConfig } from "next-intl/server";
import { hasLocale } from "next-intl";

import { APP_TIME_ZONE } from "@/lib/app-time-zone";
import { typesetMessages } from "@/lib/typeset-messages";

import { routing } from "./routing";

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested)
    ? requested
    : routing.defaultLocale;

  return {
    locale,
    timeZone: APP_TIME_ZONE,
    messages: typesetMessages((await import(`../messages/${locale}.json`)).default),
  };
});
