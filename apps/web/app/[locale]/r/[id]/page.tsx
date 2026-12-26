import { notFound, permanentRedirect } from "next/navigation";

import { getPathname } from "@/i18n/navigation";
import { routing, type AppLocale } from "@/i18n/routing";
import { isProfileUuid } from "@/lib/profile-atom-url";

type Props = {
  params: Promise<{ locale: string; id: string }>;
};

/**
 * Stable resource URL `/r/<resource uuid>`, the resource atom on Intuition
 * (ADR 0011 §2b). It only redirects (308) to the current resource page.
 */
export default async function ResourceAtomAliasPage({ params }: Props) {
  const { locale, id } = await params;
  if (!isProfileUuid(id)) {
    notFound();
  }
  const appLocale = (routing.locales as readonly string[]).includes(locale)
    ? (locale as AppLocale)
    : routing.defaultLocale;
  permanentRedirect(
    getPathname({ href: `/resources/${id.toLowerCase()}`, locale: appLocale }),
  );
}
