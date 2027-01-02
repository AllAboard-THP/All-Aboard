import { getTranslations } from "next-intl/server";

/** What accepting an invitation makes public. Read before the "Accept" button (projects.md, slice 9). */
export async function ProjectInvitationTerms() {
  const t = await getTranslations("projects.invitation");
  return (
    <div data-testid="project-invitation-terms">
      <p className="m-0">{t("ifYouAccept")}</p>
      <ul className="mt-1.5 mb-0 flex max-w-[38rem] list-disc flex-col gap-1 pl-5">
        <li>{t("termPublic")}</li>
        <li>{t("termProfile")}</li>
        <li>{t("termIntuition")}</li>
      </ul>
    </div>
  );
}
