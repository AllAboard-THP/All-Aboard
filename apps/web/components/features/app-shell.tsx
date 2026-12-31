import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";

import type { AuthMeResponse } from "@allaboard/types";

import { AppShellAuthActions } from "@/components/features/app-shell-auth-actions";
import { AppShellLayout } from "@/components/features/app-shell-layout";
import { AppShellUserMenu } from "@/components/features/app-shell-user-menu";
import { CguGate } from "@/components/features/cgu-gate";
import { LocaleSwitcher } from "@/components/features/locale-switcher";
import { SearchableQuestion } from "@/components/features/searchable-question";
import { fetchAuthMe } from "@/lib/api-server";
import { fetchSidebarBadgeCounts } from "@/lib/fetch-sidebar-badges";
import { NO_BADGES } from "@/lib/sidebar-badges";

type AppShellProps = {
  children: ReactNode;
};

export async function AppShell({ children }: AppShellProps) {
  const t = await getTranslations("studentDashboard");
  const cookieStore = await cookies();
  const token = cookieStore.get("access_token")?.value;
  let requiresCguAcceptance = false;
  let asksSearchable = false;
  let currentUser: Pick<AuthMeResponse, "userId" | "role"> & {
    displayName: string;
    avatarUrl?: string;
  } | null = null;
  let isMentor = false;
  let isAdmin = false;
  let sidebarBadges = NO_BADGES;

  if (token) {
    // Both calls only need the token: run them side by side instead of one
    // after the other. The badges are dropped when the session is not valid.
    const [meResult, badges] = await Promise.all([
      fetchAuthMe(token),
      fetchSidebarBadgeCounts(token),
    ]);
    if (meResult.ok) {
      if (!meResult.data.cguAcceptedAt) {
        requiresCguAcceptance = true;
      }
      // Null, not missing: an older API says nothing. The terms come first.
      asksSearchable = !requiresCguAcceptance && meResult.data.searchable === null;
      currentUser = {
        userId: meResult.data.userId,
        displayName:
          meResult.data.fullName?.trim() ||
          meResult.data.displayName?.trim() ||
          meResult.data.userId,
        avatarUrl: meResult.data.avatarUrl,
        role: meResult.data.role,
      };
      isMentor = meResult.data.role === "mentor" || meResult.data.role === "admin";
      isAdmin = meResult.data.role === "admin";
      sidebarBadges = badges;
    }
  }

  const headerEnd = (
    <>
      {/* Same capsule as on the public pages. */}
      <div className="rounded-xl border border-white/10 p-1">
        <LocaleSwitcher />
      </div>
      {currentUser ? (
        <AppShellUserMenu
          userId={currentUser.userId}
          displayName={currentUser.displayName}
          avatarUrl={currentUser.avatarUrl}
          role={currentUser.role}
        />
      ) : (
        <AppShellAuthActions />
      )}
    </>
  );

  return (
    <>
      <AppShellLayout
        brandName={t("brandName")}
        year={new Date().getFullYear()}
        headerEnd={headerEnd}
        sidebarBadges={sidebarBadges}
        liveBadges={currentUser !== null}
        isMentor={isMentor}
        isAdmin={isAdmin}
      >
        {asksSearchable ? <SearchableQuestion /> : null}
        {children}
      </AppShellLayout>
      {requiresCguAcceptance ? <CguGate /> : null}
    </>
  );
}
