/**
 * Consumer of `member_account.created` (ADR 0011 §2a): the operator creates
 * the account atom and `(person) linkedAccount (account)`, and the
 * `linkedAccount` predicate atom once per network if it is missing.
 *
 * Same flow as the certification consumers: ids are deterministic, so a retry
 * only creates what is still missing on-chain.
 */
import {
  accountAtom,
  LINKED_ACCOUNT_PREDICATE,
  linkedAccountTriple,
  personAtom,
} from "@allaboard/blockchain";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { AppDatabase } from "../db/client.js";
import { memberAccounts, outboxEvents } from "../db/schema.js";
import type { IntuitionChain } from "./chain.js";
import {
  createMissingAtoms,
  createTripleIfMissing,
  markProcessed,
  MAX_PUBLISH_ATTEMPTS,
  publishBackoffMs,
} from "./certification-publisher.js";
import { MEMBER_ACCOUNT_CREATED_EVENT } from "./member-accounts/accounts.js";
import type { IntuitionPublisherLog } from "./publisher.js";

export type MemberAccountLinkResult = {
  linked: number;
  skippedAlreadyLinked: number;
  orphans: number;
  deferred: number;
  errors: number;
};

export async function processMemberAccountEvents(
  db: AppDatabase,
  chain: IntuitionChain,
  options: {
    profileOrigin: string;
    log?: IntuitionPublisherLog;
    now?: () => Date;
    batchSize?: number;
    /** Restrict to these account ids (tests). */
    onlyIds?: string[];
  },
): Promise<MemberAccountLinkResult> {
  const log = options.log ?? (() => {});
  const now = options.now ?? (() => new Date());
  const result: MemberAccountLinkResult = {
    linked: 0,
    skippedAlreadyLinked: 0,
    orphans: 0,
    deferred: 0,
    errors: 0,
  };

  const pending = await db
    .select()
    .from(outboxEvents)
    .where(
      and(
        eq(outboxEvents.eventType, MEMBER_ACCOUNT_CREATED_EVENT),
        isNull(outboxEvents.processedAt),
        options.onlyIds ? inArray(outboxEvents.aggregateId, options.onlyIds) : undefined,
      ),
    )
    .orderBy(asc(outboxEvents.createdAt))
    .limit(options.batchSize ?? 20);

  for (const event of pending) {
    const [account] = await db
      .select()
      .from(memberAccounts)
      .where(eq(memberAccounts.id, event.aggregateId))
      .limit(1);

    if (!account) {
      await markProcessed(db, event.id, now());
      result.orphans += 1;
      log("member_account_link_orphan", { outboxId: event.id });
      continue;
    }
    if (account.linkedAt) {
      await markProcessed(db, event.id, now());
      result.skippedAlreadyLinked += 1;
      continue;
    }
    if (account.publishAttempts >= MAX_PUBLISH_ATTEMPTS) {
      result.deferred += 1;
      continue;
    }
    if (account.nextPublishAt && account.nextPublishAt > now()) {
      result.deferred += 1;
      continue;
    }

    try {
      const person = personAtom(options.profileOrigin, account.userId);
      const accountTerm = accountAtom(account.address);
      const link = linkedAccountTriple(person.id, accountTerm.id);

      await createMissingAtoms(chain, [person, LINKED_ACCOUNT_PREDICATE, accountTerm]);
      const linkTx = await createTripleIfMissing(chain, link);

      const linkedAt = now();
      await db
        .update(memberAccounts)
        .set({
          linkTripleId: link.id,
          // Null when the link already existed on-chain (a retry after a lost receipt).
          linkTxHash: linkTx?.hash ?? account.linkTxHash,
          linkedAt,
          publishError: null,
          nextPublishAt: null,
        })
        .where(eq(memberAccounts.id, account.id));
      await markProcessed(db, event.id, linkedAt);
      result.linked += 1;
      log("member_account_linked", {
        accountId: account.id,
        address: account.address,
        linkTripleId: link.id,
        txHash: linkTx?.hash ?? null,
      });
    } catch (err) {
      const attempts = account.publishAttempts + 1;
      const message = (err instanceof Error ? err.message : String(err)).slice(0, 500);
      await db
        .update(memberAccounts)
        .set({
          publishAttempts: attempts,
          publishError: message,
          nextPublishAt: new Date(now().getTime() + publishBackoffMs(attempts)),
        })
        .where(eq(memberAccounts.id, account.id));
      result.errors += 1;
      log("member_account_link_error", { accountId: account.id, attempts, error: message });
    }
  }

  return result;
}
