import type { SharedContext, UserConnectionResponse } from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import { ConnectionAnswer, ConnectionCancel } from "@/components/features/connection-actions";
import { ConnectionRequestDialog } from "@/components/features/connection-request-dialog";
import type { AppLocale } from "@/i18n/routing";
import { requestContextKey } from "@/lib/chat-request-client";
import { formatDate } from "@/lib/format-datetime";

/** What a member wrote with their request. */
export function ConnectionNote({ children }: { children: string }) {
  return (
    <blockquote
      className="m-0 max-w-[38rem] rounded-sm bg-secondary px-4 py-3 text-sm leading-relaxed break-words whitespace-pre-line text-foreground"
      data-testid="connection-note"
    >
      {children}
    </blockquote>
  );
}

export async function connectionContextText(context: SharedContext): Promise<string> {
  const t = await getTranslations("messages");
  return t(requestContextKey(context), { title: context.title });
}

type Props = {
  member: { id: string; name: string };
  connection: UserConnectionResponse;
};

/** Under the header of a profile: ask, answer, or where it stands (connections.md, slice 3). */
export async function MemberConnection({ member, connection }: Props) {
  const t = await getTranslations("crew.profile");
  const locale = (await getLocale()) as AppLocale;
  const { state, requestBlocker, context, note } = connection;
  // The line about messages already says these two.
  if (requestBlocker === "blocked" || requestBlocker === "contact_not_allowed") return null;

  const { name } = member;
  const date = connection.at ? formatDate(connection.at, locale) : "";
  const text =
    state === "connected" ? t("connected", { date })
    : state === "outgoing" ? t("outgoing", { name, date })
    : state === "incoming" ? t(connection.ignored ? "ignored" : "incoming", { name })
    : requestBlocker ? t("tooSoon", { name })
    : null;
  const shared = context ? await connectionContextText(context) : null;

  return (
    <div
      className="mt-5 flex flex-col items-start gap-3 text-sm text-copy"
      data-testid="member-connection"
      data-state={state}
    >
      {text || shared ?
        <div className="grid gap-1">
          {text ? <p className="m-0">{text}</p> : null}
          {shared ? <p className="m-0 text-muted-foreground">{shared}</p> : null}
        </div>
      : null}
      {note ? <ConnectionNote>{note}</ConnectionNote> : null}
      <div className="flex flex-wrap items-center gap-2 empty:hidden">
        {connection.canRequest ?
          <ConnectionRequestDialog member={member} noteRequired={connection.noteRequired} />
        : null}
        {state === "incoming" ?
          <ConnectionAnswer member={member} ignored={connection.ignored} />
        : null}
        {state === "outgoing" ? <ConnectionCancel member={member} /> : null}
      </div>
    </div>
  );
}
