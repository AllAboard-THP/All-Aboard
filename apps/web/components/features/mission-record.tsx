import type { MissionAuthorRecord, MissionPerson } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Avatar, AvatarFallback, AvatarImage } from "@allaboard/ui/components/avatar";
import { Card, CardContent } from "@allaboard/ui/components/card";
import { RowMeta } from "@allaboard/ui/components/rows";

import { initialsOf } from "@/components/features/profile-avatar";
import { Link } from "@/i18n/navigation";

/** True when there is at least one fact to read. */
export function hasRecord(record: MissionAuthorRecord): boolean {
  return (
    record.completedMissions > 0 || record.validatedPeople > 0 || record.answerDays !== undefined
  );
}

/**
 * "2 missions completed · 3 people validated · Usually answers within 2 days"
 * (missions.md, slice 10). Facts, never a score. One at zero is left out.
 */
export async function MissionRecordFacts({ record }: { record: MissionAuthorRecord }) {
  const t = await getTranslations("missions.record");
  if (!hasRecord(record)) return null;
  return (
    <RowMeta className="facts gap-x-0" data-testid="mission-record">
      {record.completedMissions > 0 ?
        <span>{t("completed", { count: record.completedMissions })}</span>
      : null}
      {record.validatedPeople > 0 ?
        <span>{t("people", { count: record.validatedPeople })}</span>
      : null}
      {record.answerDays !== undefined ?
        <span>{t("answers", { count: record.answerDays })}</span>
      : null}
    </RowMeta>
  );
}

/** On a mission: who posts it, and what they have done. */
export async function MissionAuthorCard({
  author,
  record,
}: {
  author: MissionPerson;
  record: MissionAuthorRecord;
}) {
  const t = await getTranslations("missions.record");
  return (
    <Card data-testid="mission-author">
      <CardContent>
        <section aria-label={t("title")} className="flex items-start gap-4">
          <Avatar className="size-11 border border-border">
            {author.avatarUrl ? <AvatarImage src={author.avatarUrl} alt="" /> : null}
            <AvatarFallback>{initialsOf(author.displayName)}</AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-col gap-1">
            <p className="m-0 text-foreground">
              <Link href={`/users/${author.id}`} className="link-quiet font-[620]">
                {author.displayName}
              </Link>
            </p>
            {author.headline ?
              <p className="m-0 text-sm text-copy">{author.headline}</p>
            : null}
            <MissionRecordFacts record={record} />
          </div>
        </section>
      </CardContent>
    </Card>
  );
}
