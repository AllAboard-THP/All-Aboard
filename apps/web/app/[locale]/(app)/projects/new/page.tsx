import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";

import { ProjectFormPage } from "@/components/features/project-form-page";
import { redirect } from "@/i18n/navigation";
import { fetchAuthMe, fetchSkills } from "@/lib/api-server";

export const dynamic = "force-dynamic";

/** Any signed-in member. */
export default async function NewProjectPage() {
  const locale = await getLocale();
  const token = (await cookies()).get("access_token")?.value;
  if (!token) {
    redirect({ href: "/login?returnTo=%2Fprojects%2Fnew", locale });
  }
  const [me, skills] = await Promise.all([fetchAuthMe(token!), fetchSkills()]);
  if (!me.ok) {
    redirect({ href: "/login?returnTo=%2Fprojects%2Fnew", locale });
  }
  const ownerId = me.ok ? (me.data.id ?? me.data.userId) : "";
  return <ProjectFormPage skills={skills.ok ? skills.data.items : []} ownerId={ownerId} />;
}
