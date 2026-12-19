import { cookies } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";

import { MessagesPageContent } from "@/components/features/messages-page-content";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import {
  fetchAuthMe,
  fetchConversationMessages,
  fetchConversations,
} from "@/lib/api-server";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  /** #241 lot 3: `?message=<id>` opens the thread on a search hit. */
  searchParams: Promise<{ message?: string }>;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Opens on the hit when it still exists, otherwise on the latest messages. */
async function loadThread(id: string, token: string, focusMessageId: string | undefined) {
  if (focusMessageId) {
    const around = await fetchConversationMessages(id, token, { around: focusMessageId });
    if (around.ok || around.status !== 404) return { result: around, focused: around.ok };
  }
  return { result: await fetchConversationMessages(id, token), focused: false };
}

export default async function MessagesThreadPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { message } = await searchParams;
  const focusMessageId = message && UUID.test(message) ? message : undefined;
  const t = await getTranslations("messages");
  const locale = (await getLocale()) as AppLocale;
  const cookieStore = await cookies();
  const token = cookieStore.get("access_token")?.value;

  if (!token) {
    return (
      <div className="mx-auto w-full max-w-3xl p-6">
        <Alert data-testid="messages-unauthenticated">
          <AlertTitle>{t("loginRequiredTitle")}</AlertTitle>
          <AlertDescription>
            {t.rich("loginRequiredDescription", {
              link: () => (
                <Link
                  href="/login?returnTo=%2Fmessages"
                  className="text-primary underline"
                >
                  {t("loginRequiredLink")}
                </Link>
              ),
            })}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const meResult = await fetchAuthMe(token);
  if (!meResult.ok) {
    return (
      <div className="mx-auto w-full max-w-3xl p-6">
        <Alert variant="destructive" data-testid="messages-auth-error">
          <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
          <AlertDescription>{meResult.error}</AlertDescription>
        </Alert>
      </div>
    );
  }

  const [inboxResult, thread] = await Promise.all([
    fetchConversations(token),
    loadThread(id, token, focusMessageId),
  ]);
  const messagesResult = thread.result;
  const messagesFocused = thread.focused;

  const currentUser = {
    userId: meResult.data.userId,
    displayName:
      meResult.data.fullName?.trim() ||
      meResult.data.displayName?.trim() ||
      meResult.data.userId,
    avatarUrl: meResult.data.avatarUrl,
  };

  return (
    <MessagesPageContent
      locale={locale}
      selectedConversationId={id}
      inboxItems={inboxResult.ok ? inboxResult.data.items : []}
      inboxError={inboxResult.ok ? null : inboxResult.error}
      messages={messagesResult.ok ? messagesResult.data : null}
      messagesError={messagesResult.ok ? null : messagesResult.error}
      currentUser={currentUser}
      focusMessageId={messagesFocused ? focusMessageId : undefined}
    />
  );
}
