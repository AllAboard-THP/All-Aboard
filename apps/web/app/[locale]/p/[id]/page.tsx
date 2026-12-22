import { notFound, permanentRedirect } from "next/navigation";

import { getPathname } from "@/i18n/navigation";
import { routing, type AppLocale } from "@/i18n/routing";
import { isProfileUuid } from "@/lib/profile-atom-url";

type Props = {
  params: Promise<{ locale: string; id: string }>;
};

/**
 * Stable project URL `/p/<project uuid>`, the future project atom on
 * Intuition (Docs/product/projects.md). It only redirects (308) to the page.
 */
export default async function ProjectAtomAliasPage({ params }: Props) {
  const { locale, id } = await params;
  if (!isProfileUuid(id)) {
    notFound();
  }
  const appLocale = (routing.locales as readonly string[]).includes(locale)
    ? (locale as AppLocale)
    : routing.defaultLocale;
  permanentRedirect(
    getPathname({ href: `/projects/${id.toLowerCase()}`, locale: appLocale }),
  );
}
