/**
 * Erases a member for good: their account, everything they wrote, and their files
 * (Docs/deployment/runbooks/delete-member.md). The privacy policy promises it.
 *
 * Deleting the row in `users` is not enough. Requests, replies, likes and bookmarks
 * name their author in a text column without a foreign key, the summary of a resolved
 * request quotes the replies, a conversation left with one person shows nowhere, the
 * outbox keeps copies, and no file goes with a row.
 */
import { sql, type SQL } from "drizzle-orm";

import { isUuid } from "../auth/passkey/config.js";
import type { AppDatabase } from "../db/client.js";
import { enqueueHelpRequestSummary } from "../intuition/outbox.js";
import { getAvatarStorage } from "../lib/avatar-storage.js";
import { getMediaStorage } from "../lib/media-storage/index.js";
import { getProjectCoverStorage } from "../lib/project-cover-storage.js";
import { displayNameFromUser } from "../lib/user-mappers.js";

type Tx = Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];

/** Where the files are. Deleting one that is not there succeeds, so a second run is safe. */
export type MemberFileStorages = {
  messages: { delete(key: string): Promise<void> };
  avatars: { delete(userId: string): Promise<void> };
  covers: { delete(projectId: string, version: string): Promise<void> };
};

const configuredStorages = (): MemberFileStorages => ({
  messages: getMediaStorage(),
  avatars: getAvatarStorage(),
  covers: getProjectCoverStorage(),
});

/** What the member made. */
const OWN_CONTENT = {
  requests: (id, names) => sql`select count(*) from help_requests where author_id in ${names}`,
  replies: (id, names) => sql`select count(*) from responses where author_id in ${names}`,
  messages: (id) => sql`select count(*) from messages where user_id = ${id}`,
  resources: (id) => sql`select count(*) from resources where user_id = ${id}`,
  projects: (id) => sql`select count(*) from projects where owner_id = ${id}`,
  missions: (id) => sql`select count(*) from missions where author_id = ${id}`,
  missionApplications: (id) =>
    sql`select count(*) from mission_applications where applicant_id = ${id}`,
  plusOnesGiven: (id) => sql`select count(*) from certifications where attester_id = ${id}`,
} satisfies Record<string, Count>;

/** What other people made, and lose because it hangs on something of the member. */
const OTHERS_CONTENT = {
  repliesToTheirRequests: (id, names) => sql`
    select count(*) from responses r join help_requests h on h.id = r.help_request_id
    where h.author_id in ${names} and r.author_id not in ${names}`,
  messagesWrittenToThem: (id) => sql`
    select count(*) from messages m
    join conversation_participants p on p.conversation_id = m.conversation_id
    where p.user_id = ${id} and m.user_id <> ${id}`,
  applicationsToTheirMissions: (id) => sql`
    select count(*) from mission_applications a join missions m on m.id = a.mission_id
    where m.author_id = ${id}`,
  missionsTheyValidated: (id) => sql`
    select count(*) from experience_certifications e join missions m on m.id = e.mission_id
    where (e.attester_id = ${id} or m.author_id = ${id}) and e.recipient_id <> ${id}`,
  contributorsOfTheirProjects: (id) => sql`
    select count(*) from project_contributors c join projects p on p.id = c.project_id
    where p.owner_id = ${id} and c.user_id <> ${id}`,
} satisfies Record<string, Count>;

/** Read them before deleting: the copy of what was reported goes too. */
const OPEN_REPORTS = (id: string) => sql`
  select (select count(*) from chat_reports
          where status = 'open' and ${id} in (reporter_id, reported_user_id))
       + (select count(*) from project_reports r join projects p on p.id = r.project_id
          where r.status = 'open' and ${id} in (r.reporter_id, p.owner_id)) as count`;

type Count = (id: string, names: SQL) => SQL;
type Counts<T> = { [K in keyof T]: number };

export type MemberDeletion = {
  member: { id: string; displayName: string };
  /** False for a dry run: everything was rolled back, and no file was touched. */
  deleted: boolean;
  own: Counts<typeof OWN_CONTENT>;
  others: Counts<typeof OTHERS_CONTENT>;
  openReports: number;
  files: { messages: number; covers: number };
};

export class MemberDeletionRefused extends Error {}

/** Undoes a dry run. */
class Rollback extends Error {
  constructor(readonly result: MemberDeletion) {
    super("dry run");
  }
}

async function rows<T>(tx: Tx, query: SQL): Promise<T[]> {
  return (await tx.execute(query)).rows as T[];
}

async function countEach<T extends Record<string, Count>>(
  tx: Tx,
  queries: T,
  id: string,
  names: SQL,
): Promise<Counts<T>> {
  const counts: Record<string, number> = {};
  for (const [name, query] of Object.entries(queries)) {
    const [row] = await rows<{ count: string }>(tx, query(id, names));
    counts[name] = Number(row!.count);
  }
  return counts as Counts<T>;
}

/** Ids of the rows that go and that the outbox, or someone's signature, may name. */
const publishedRows = (id: string, names: SQL) => sql`
  select id from help_requests where author_id in ${names}
  union all select id from certifications where ${id} in (attester_id, recipient_id)
  union all select e.id from experience_certifications e join missions m on m.id = e.mission_id
    where ${id} in (e.attester_id, e.recipient_id, m.author_id)
  union all select id from resources where user_id = ${id}
  union all select v.id from resource_votes v join resources r on r.id = v.resource_id
    where ${id} in (v.voter_id, r.user_id)
  union all select id from projects where owner_id = ${id}
  union all select v.id from project_votes v join projects p on p.id = v.project_id
    where ${id} in (v.voter_id, p.owner_id)
  union all select c.id from project_contributors c join projects p on p.id = c.project_id
    where ${id} in (c.user_id, p.owner_id)
  union all select id from member_accounts where user_id = ${id}`;

/**
 * Columns that still hold the id of the member, whatever the table: alone, or inside
 * JSON or a composed key. Not inside a text: anyone may link to a profile. A table
 * added later and forgotten here stops the deletion instead of leaving a trace.
 */
async function leftovers(tx: Tx, id: string): Promise<string[]> {
  const columns = await rows<{ table: string; column: string; type: string }>(
    tx,
    sql`select c.table_name as "table", c.column_name as "column", c.data_type as "type"
        from information_schema.columns c
        join information_schema.tables t using (table_schema, table_name)
        where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
          and c.data_type in ('uuid', 'text', 'character varying', 'jsonb')`,
  );
  const checks = columns.map(({ table, column, type }) => {
    const value = sql.identifier(column);
    const names =
      type === "uuid" ? sql`${value} = ${id}`
      : type === "jsonb" ? sql`strpos(${value}::text, ${id}) > 0`
      : column.endsWith("_key") ? sql`strpos(${value}, ${id}) > 0`
      : sql`${value} = ${id}`;
    return sql`select ${`${table}.${column}`}::text as name
               where exists (select 1 from ${sql.identifier(table)} where ${names})`;
  });
  const found = await rows<{ name: string }>(tx, sql.join(checks, sql` union all `));
  return found.map((row) => row.name);
}

/**
 * Deletes the member `id`, or only says what would go with `dryRun`. All or nothing:
 * the files go last, before the commit, so that a storage that fails cancels the rest
 * and the command can run again.
 */
export async function deleteMember(
  db: AppDatabase,
  id: string,
  options: { dryRun: boolean; storages?: MemberFileStorages },
): Promise<MemberDeletion> {
  if (!isUuid(id)) throw new MemberDeletionRefused("This is not the id of a member.");
  try {
    return await db.transaction(async (tx) => {
      // These two locks wait for what is being written about this member, a file included,
      // then make whoever comes next wait, and fail on the missing row.
      const [user] = await rows<{ email: string; fullName: string | null; role: string }>(
        tx,
        sql`select email, full_name as "fullName", role from users where id = ${id} for update`,
      );
      if (!user) throw new MemberDeletionRefused("No member has this id.");
      if (user.role === "admin") {
        throw new MemberDeletionRefused(
          "This member is an admin. Take the role away first, in Admin > Users.",
        );
      }
      await tx.execute(sql`
        select 1 from conversations where id in
          (select conversation_id from conversation_participants where user_id = ${id})
        for update`);
      // Before June 2026, the address was the author (migration 0049).
      const names = sql`(${id}, ${user.email})`;
      const result: MemberDeletion = {
        member: { id, displayName: displayNameFromUser(user) },
        deleted: !options.dryRun,
        own: await countEach(tx, OWN_CONTENT, id, names),
        others: await countEach(tx, OTHERS_CONTENT, id, names),
        openReports: Number((await rows<{ count: string }>(tx, OPEN_REPORTS(id)))[0]!.count),
        files: { messages: 0, covers: 0 },
      };

      const messageFiles = await rows<{ key: string }>(
        tx,
        sql`select attachment_key as key from messages m
            join conversation_participants p on p.conversation_id = m.conversation_id
            where p.user_id = ${id} and attachment_key is not null
            union select snapshot_attachment_key from chat_reports
            where ${id} in (reporter_id, reported_user_id) and snapshot_attachment_key is not null`,
      );
      const covers = await rows<{ projectId: string; version: string }>(
        tx,
        sql`select id as "projectId", cover_version as version from projects
            where owner_id = ${id} and cover_version is not null
            union select r.project_id, r.snapshot_cover_version from project_reports r
            join projects p on p.id = r.project_id
            where p.owner_id = ${id} and r.snapshot_cover_version is not null`,
      );
      result.files = { messages: messageFiles.length, covers: covers.length };

      // Nothing about them is published from now on, and nobody is asked to sign a
      // +1 that no longer exists. What is on-chain already stays there.
      await tx.execute(sql`
        update member_attestations set status = 'cancelled', updated_at = now()
        where status = 'pending' and user_id <> ${id}
          and source_id in (${publishedRows(id, names)})`);
      await tx.execute(sql`
        delete from outbox_events where aggregate_id in (${publishedRows(id, names)})`);

      // A summary quotes the replies, with the names of their authors.
      const quoted = await rows<{ id: string; status: string }>(
        tx,
        sql`update help_requests set ai_summary = null
            where author_id not in ${names}
              and id in (select help_request_id from responses where author_id in ${names})
            returning id, status`,
      );
      for (const request of quoted) {
        if (request.status === "resolved") await enqueueHelpRequestSummary(tx, request.id);
      }

      // Counters kept on the rows of other people.
      await tx.execute(sql`
        update subjects s set posts_count = greatest(0, s.posts_count - gone.count)
        from (select subject_id, count(*)::int as count from help_requests
              where author_id in ${names} and deleted_at is null group by subject_id) gone
        where s.id = gone.subject_id`);
      for (const [table, author, counter] of [
        ["responses", "author_id", "responses_count"],
        ["likes", "user_id", "likes_count"],
        ["bookmarks", "user_id", "bookmarks_count"],
      ] as const) {
        const count = sql.identifier(counter);
        await tx.execute(sql`
          with gone as (
            delete from ${sql.identifier(table)}
            where ${sql.identifier(author)} in ${names} returning help_request_id
          )
          update help_requests h set ${count} = greatest(0, h.${count} - g.count)
          from (select help_request_id, count(*)::int as count from gone group by 1) g
          where h.id = g.help_request_id`);
      }

      await tx.execute(sql`delete from help_requests where author_id in ${names}`);
      await tx.execute(sql`
        delete from conversations where id in
          (select conversation_id from conversation_participants where user_id = ${id})`);
      await tx.execute(sql`delete from users where id = ${id}`);

      const left = await leftovers(tx, id);
      if (left.length > 0) {
        throw new Error(
          `Nothing was deleted: ${left.join(", ")} would still name this member. ` +
            "Add it to services/delete-member.ts.",
        );
      }
      if (options.dryRun) throw new Rollback(result);

      const storages = options.storages ?? configuredStorages();
      await storages.avatars.delete(id);
      for (const { projectId, version } of covers) await storages.covers.delete(projectId, version);
      for (const { key } of messageFiles) await storages.messages.delete(key);
      return result;
    });
  } catch (error) {
    if (error instanceof Rollback) return error.result;
    throw error;
  }
}

/**
 * The member an admin means: an id, the address of their profile, or their email.
 * Null when nobody matches.
 */
export async function findMemberId(db: AppDatabase, target: string): Promise<string | null> {
  const wanted = target.trim().toLowerCase();
  const id = wanted.match(/(?:^|\/(?:users|u)\/)([0-9a-f-]{36})(?:[/?#]|$)/)?.[1];
  const where = id && isUuid(id) ? sql`id = ${id}` : sql`lower(email) = ${wanted}`;
  const { rows: found } = await db.execute(sql`select id from users where ${where}`);
  return (found[0] as { id: string } | undefined)?.id ?? null;
}
