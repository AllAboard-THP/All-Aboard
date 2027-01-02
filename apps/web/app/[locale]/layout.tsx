import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";

import "../globals.css";

import { LocaleBridge } from "@/components/features/locale-bridge";
import { Providers } from "../providers";
import { routing } from "@/i18n/routing";
import { APP_TIME_ZONE } from "@/lib/app-time-zone";

type Props = {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
};

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "metadata" });
  // A declared icon stops browsers asking for /favicon.ico (404).
  return { title: t("title"), icons: { icon: "/icon.svg" } };
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;

  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  setRequestLocale(locale);
  const messages = await getMessages();

  return (
    <html lang={locale} className="dark" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <NextIntlClientProvider locale={locale} messages={messages} timeZone={APP_TIME_ZONE}>
          <Providers>
            <LocaleBridge>{children}</LocaleBridge>
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
