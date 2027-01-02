import type {
  ChatMessage,
  ConversationInboxItem,
  MessagesListResponse,
} from "@allaboard/types";
import { ArrowLeftIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import { SailMark } from "@allaboard/ui/components/sail-mark";
import { cn } from "@allaboard/ui/lib/utils";

import { ChatThread } from "@/components/features/chat-thread";
import { MessagesInbox } from "@/components/features/messages-inbox";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";

type CurrentUser = {
  userId: string;
  displayName: string;
  avatarUrl?: string;
};

type Props = {
  locale: AppLocale;
  selectedConversationId: string | null;
  inboxItems: ConversationInboxItem[];
  inboxError: string | null;
  messages: MessagesListResponse | null;
  messagesError: string | null;
  currentUser: CurrentUser;
  /** #241 lot 3: scroll to and highlight this message (search hit). */
  focusMessageId?: string;
};

export async function MessagesPageContent({
  locale,
  selectedConversationId,
  inboxItems,
  inboxError,
  messages,
  messagesError,
  currentUser,
  focusMessageId,
}: Props) {
  const t = await getTranslations("messages");

  const selectedItem =
    selectedConversationId ?
      inboxItems.find((item) => item.id === selectedConversationId)
    : null;

  const threadMessages: ChatMessage[] = messages?.items ?? [];
  const peerFromMessages = threadMessages.find(
    (m) => m.userId !== currentUser.userId,
  );
  const peerDisplayName =
    selectedItem?.otherParticipant.displayName ??
    peerFromMessages?.userName ??
    t("unknownPeer");
  const peerAvatarUrl =
    selectedItem?.otherParticipant.avatarUrl ?? peerFromMessages?.avatarUrl;
  const showMobileThread = Boolean(selectedConversationId);

  return (
    <Page width="wide" className="pb-0">
      {/* A short screen, or a conversation on a phone, keeps its height for the messages. */}
      <PageHeader
        title={t("title")}
        className={cn("[@media(max-height:47rem)]:sr-only", showMobileThread && "max-md:sr-only")}
      />
      <div
        className={cn(
          "surface-card flex h-[calc(100dvh-16.5rem)] min-h-[28rem] overflow-hidden [@media(max-height:47rem)]:h-[calc(100dvh-10.5rem)]",
          showMobileThread &&
            "max-sm:-mx-5 max-sm:-mt-5 max-sm:h-[calc(100dvh-4.25rem)] max-sm:rounded-none max-sm:border-x-0 max-sm:border-t-0",
        )}
        data-testid="messages-shell"
      >
        <aside
          className={
            showMobileThread ?
              "hidden w-full flex-col border-r border-border md:flex md:w-[21rem]"
            : "flex w-full flex-col border-r border-border md:w-[21rem]"
          }
        >
          {inboxError ? (
            <div className="p-4">
              <Alert variant="destructive" data-testid="messages-inbox-error">
                <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
                <AlertDescription>{inboxError}</AlertDescription>
              </Alert>
            </div>
          ) : (
            <MessagesInbox
              items={inboxItems}
              selectedId={selectedConversationId}
              selectedState={messages?.requestState}
              locale={locale}
            />
          )}
        </aside>

        <section
          className={
            showMobileThread ?
              "flex min-h-0 flex-1 flex-col bg-background"
            : "hidden min-h-0 flex-1 flex-col bg-background md:flex"
          }
        >
          {selectedConversationId && messagesError ?
            <div className="p-6">
              <Alert variant="destructive" data-testid="messages-thread-error">
                <AlertTitle>{t("threadErrorTitle")}</AlertTitle>
                <AlertDescription>{messagesError}</AlertDescription>
              </Alert>
            </div>
          : selectedConversationId ?
            <div className="flex min-h-0 flex-1 flex-col">
              <ChatThread
                conversationId={selectedConversationId}
                initialMessages={threadMessages}
                currentUser={currentUser}
                locale={locale}
                peerDisplayName={peerDisplayName}
                peerAvatarUrl={peerAvatarUrl}
                peerId={selectedItem?.otherParticipant.id ?? peerFromMessages?.userId}
                topic={selectedItem?.topic}
                back={
                  <Link
                    href="/messages"
                    aria-label={t("backToInbox")}
                    title={t("backToInbox")}
                    className="-ml-2 flex size-9 shrink-0 items-center justify-center rounded-md text-copy transition-colors duration-300 hover:text-primary md:hidden"
                    data-testid="messages-back-to-inbox"
                  >
                    <ArrowLeftIcon className="size-5" aria-hidden />
                  </Link>
                }
                blockedByMe={messages?.blockedByMe ?? selectedItem?.blockedByMe ?? false}
                canSend={messages?.canSend ?? selectedItem?.canSend ?? true}
                requestState={messages?.requestState}
                requestContext={messages?.context}
                sendBlocker={messages?.sendBlocker}
                nextMessageIsRequest={messages?.nextMessageIsRequest}
                peerLastReadAt={messages?.peerLastReadAt}
                focusMessageId={focusMessageId}
                hasOlder={messages?.hasOlder ?? false}
                hasNewer={messages?.hasNewer ?? false}
              />
            </div>
          : <div
              className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center text-muted-foreground"
              data-testid="messages-empty-thread"
            >
              <SailMark className="h-14 w-auto opacity-50" />
              <p className="m-0">{t("selectConversation")}</p>
            </div>
          }
        </section>
      </div>
    </Page>
  );
}
