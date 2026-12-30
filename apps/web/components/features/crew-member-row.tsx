import type { ConnectionMember } from "@allaboard/types";
import type { ReactNode } from "react";

import { Avatar, AvatarFallback, AvatarImage } from "@allaboard/ui/components/avatar";

import { initialsOf } from "@/components/features/profile-avatar";
import { Link } from "@/i18n/navigation";

/** One member of a crew list. On a phone the actions go under the text. */
export function CrewMemberRow({
  member,
  meta,
  testId,
  actions,
  children,
}: {
  member: ConnectionMember;
  meta?: ReactNode;
  testId: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div
      className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3.5 gap-y-3 px-(--gutter) py-4 sm:grid-cols-[auto_minmax(0,1fr)_auto]"
      data-testid={testId}
    >
      <Avatar className="size-10">
        {member.avatarUrl ? <AvatarImage src={member.avatarUrl} alt="" /> : null}
        <AvatarFallback>{initialsOf(member.displayName)}</AvatarFallback>
      </Avatar>
      <div className="grid min-w-0 gap-1.5 self-center">
        <div>
          <Link
            href={`/users/${member.id}`}
            className="font-[500] break-words text-foreground transition-colors duration-300 hover:text-primary"
          >
            {member.displayName}
          </Link>
          {member.headline ?
            <p className="m-0 text-sm break-words text-copy">{member.headline}</p>
          : null}
          {meta ? <div className="facts mt-0.5 text-meta text-muted-foreground">{meta}</div> : null}
        </div>
        {children}
      </div>
      {actions ?
        <div className="flex flex-wrap items-center gap-2 max-sm:col-start-2 sm:self-start">
          {actions}
        </div>
      : null}
    </div>
  );
}
