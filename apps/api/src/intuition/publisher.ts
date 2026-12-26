import { and, asc, eq, isNull } from "drizzle-orm";
import type { HelpRequestCreatedOutboxPayload } from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import { helpRequests, outboxEvents } from "../db/schema.js";
import { createIntuitionChain, type IntuitionChain } from "./chain.js";
import { processCertificationEvents } from "./certification-publisher.js";
import { processExperienceEvents } from "./experience-publisher.js";
import { processMemberAccountEvents } from "./member-account-publisher.js";
import { processResourceEvents } from "./resource-publisher.js";
import { processProjectContributorEvents } from "./project-contributor-publisher.js";
import { processProjectEvents } from "./project-publisher.js";
import { loadMemberAccountsConfig } from "./member-accounts/config.js";
import { getMemberAccountsInfra } from "./member-accounts/index.js";
import { trackMemberOperations } from "./member-accounts/signing.js";
import { loadTopUpConfig, topUpMemberAccounts } from "./member-accounts/top-ups.js";
import {
  loadIntuitionConfig,
  projectVotesOnChainEnabled,
  resourceVotesOnChainEnabled,
  type IntuitionConfig,
} from "./config.js";
import { HELP_REQUEST_CREATED } from "./outbox.js";
import {
  BALANCE_REFRESH_MS,
  getCertificationPublisherStatus,
  isLowBalance,
  setCertificationPublisherStatus,
} from "./publisher-status.js";
import {
  publishHelpRequestCreatedToIntuition,
  type PublishHelpRequestResult,
} from "./stub-publisher.js";

export type IntuitionPublisherLog = (
  message: string,
  meta?: Record<string, unknown>,
) => void;

export type ProcessOutboxResult = {
  processed: number;
  skippedAlreadyPublished: number;
  publishErrors: number;
};

export type PublishHelpRequestFn = (
  payload: HelpRequestCreatedOutboxPayload,
  config: IntuitionConfig,
) => Promise<PublishHelpRequestResult>;

const DEFAULT_BATCH = 50;

function logPublishResult(
  result: PublishHelpRequestResult,
  payload: HelpRequestCreatedOutboxPayload,
  config: IntuitionConfig,
  log: IntuitionPublisherLog,
): void {
  log("intuition_publish_stub", {
    eventType: HELP_REQUEST_CREATED,
    helpRequestId: payload.id,
    title: payload.title,
    authorId: payload.authorId,
    tags: payload.tags ?? [],
    externalId: result.externalId,
    networkId: config.networkId,
    rpcConfigured: Boolean(config.rpcUrl),
    graphqlConfigured: Boolean(config.graphqlUrl),
  });
}

export async function processPendingOutboxEvents(
  db: AppDatabase,
  options?: {
    batchSize?: number;
    config?: IntuitionConfig;
    log?: IntuitionPublisherLog;
    now?: () => Date;
    publishFn?: PublishHelpRequestFn;
  },
): Promise<ProcessOutboxResult> {
  const config = options?.config ?? loadIntuitionConfig();
  const log = options?.log ?? (() => {});
  const now = options?.now ?? (() => new Date());
  const batchSize = options?.batchSize ?? DEFAULT_BATCH;
  const publishFn =
    options?.publishFn ?? publishHelpRequestCreatedToIntuition;

  const pending = await db
    .select()
    .from(outboxEvents)
    .where(
      and(
        eq(outboxEvents.eventType, HELP_REQUEST_CREATED),
        isNull(outboxEvents.processedAt),
      ),
    )
    .orderBy(asc(outboxEvents.createdAt))
    .limit(batchSize);

  let processed = 0;
  let skippedAlreadyPublished = 0;
  let publishErrors = 0;

  for (const event of pending) {
    const payload = event.payload as HelpRequestCreatedOutboxPayload;
    const [request] = await db
      .select({
        intuitionStubAckedAt: helpRequests.intuitionStubAckedAt,
      })
      .from(helpRequests)
      .where(eq(helpRequests.id, event.aggregateId))
      .limit(1);

    if (!request) {
      await db
        .update(outboxEvents)
        .set({ processedAt: now() })
        .where(eq(outboxEvents.id, event.id));
      processed += 1;
      log("intuition_outbox_orphan", {
        outboxId: event.id,
        aggregateId: event.aggregateId,
      });
      continue;
    }

    if (request.intuitionStubAckedAt) {
      await db
        .update(outboxEvents)
        .set({ processedAt: now() })
        .where(
          and(
            eq(outboxEvents.id, event.id),
            isNull(outboxEvents.processedAt),
          ),
        );
      skippedAlreadyPublished += 1;
      processed += 1;
      continue;
    }

    let publishResult: PublishHelpRequestResult;
    try {
      publishResult = await publishFn(payload, config);
      logPublishResult(publishResult, payload, config, log);
    } catch (err) {
      publishErrors += 1;
      log("intuition_publish_error", {
        outboxId: event.id,
        helpRequestId: payload.id,
        error: err instanceof Error ? err.message : String(err),
      });
      continue;
    }

    const publishedAt = now();
    await db
      .update(helpRequests)
      .set({ intuitionStubAckedAt: publishedAt })
      .where(
        and(
          eq(helpRequests.id, event.aggregateId),
          isNull(helpRequests.intuitionStubAckedAt),
        ),
      );

    await db
      .update(outboxEvents)
      .set({ processedAt: publishedAt })
      .where(
        and(eq(outboxEvents.id, event.id), isNull(outboxEvents.processedAt)),
      );

    processed += 1;
  }

  return { processed, skippedAlreadyPublished, publishErrors };
}

/** How often the operator checks member account balances (ADR 0011 §4). */
export const TOP_UP_INTERVAL_MS = 10 * 60 * 1000;

export type IntuitionPublisherHandle = {
  stop: () => void;
};

/**
 * Certification consumer, or null when it must stay off: no operator key or
 * no profile origin. Events then wait in the outbox (ADR 0009 §1).
 */
function publisherOff(log: IntuitionPublisherLog, reason: string): null {
  setCertificationPublisherStatus({ state: "off", reason });
  log("certification_publisher_off", { reason });
  return null;
}

export function createCertificationChain(
  config: IntuitionConfig,
  log: IntuitionPublisherLog,
): IntuitionChain | null {
  if (!config.publisherPrivateKey) {
    return publisherOff(log, "no INTUITION_PUBLISHER_PRIVATE_KEY");
  }
  if (!config.profileOrigin) {
    return publisherOff(log, "no INTUITION_PROFILE_ORIGIN");
  }
  try {
    return createIntuitionChain({
      privateKey: config.publisherPrivateKey,
      rpcUrl: config.rpcUrl,
      networkId: config.networkId,
      multiVaultAddress: config.multiVaultAddress,
    });
  } catch (err) {
    // Never log the key; only the reason.
    return publisherOff(
      log,
      err instanceof Error ? err.message : "invalid configuration",
    );
  }
}

/**
 * Reads the operator balance into the shared status. Logs
 * `certification_publisher_low_balance` when it drops under the threshold.
 */
export async function refreshOperatorBalance(
  chain: IntuitionChain,
  log: IntuitionPublisherLog,
  now: () => Date = () => new Date(),
): Promise<void> {
  const previous = getCertificationPublisherStatus();
  const wasLow = previous.state === "on" ? previous.lowBalance : null;
  try {
    const balance = await chain.balance();
    const lowBalance = isLowBalance(balance);
    setCertificationPublisherStatus({
      state: "on",
      operator: chain.operatorAddress,
      balance,
      lowBalance,
      balanceCheckedAt: now().toISOString(),
    });
    if (lowBalance && wasLow !== true) {
      log("certification_publisher_low_balance", {
        operator: chain.operatorAddress,
        balance,
      });
    }
  } catch (err) {
    log("certification_publisher_balance_error", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export function startIntuitionPublisher(
  db: AppDatabase,
  options?: { log?: IntuitionPublisherLog; chain?: IntuitionChain | null },
): IntuitionPublisherHandle | null {
  const config = loadIntuitionConfig();
  if (!config.publisherEnabled) {
    setCertificationPublisherStatus({
      state: "off",
      reason: "INTUITION_PUBLISHER_ENABLED=false",
    });
    return null;
  }

  const log = options?.log ?? ((message, meta) => {
    console.log(`[intuition-publisher] ${message}`, meta ?? "");
  });

  const chain =
    options?.chain !== undefined
      ? options.chain
      : createCertificationChain(config, log);
  let balanceCheckedAt = 0;
  if (chain) {
    setCertificationPublisherStatus({
      state: "on",
      operator: chain.operatorAddress,
      balance: null,
      lowBalance: null,
      balanceCheckedAt: null,
    });
    balanceCheckedAt = Date.now();
    void refreshOperatorBalance(chain, log).then(() => {
      const status = getCertificationPublisherStatus();
      if (status.state === "on") {
        log("certification_publisher_on", {
          operator: status.operator,
          balance: status.balance,
          lowBalance: status.lowBalance,
        });
      }
    });
  } else if (options?.chain === null) {
    setCertificationPublisherStatus({ state: "off", reason: "no chain" });
  }

  // Top-ups only matter once members can send operations (bundler and paymaster set).
  const topUps = loadMemberAccountsConfig().enabled ? loadTopUpConfig() : null;
  let toppedUpAt = 0;

  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await processPendingOutboxEvents(db, { config, log });
      // Receipts of member operations need the bundler only, not the operator key.
      const memberInfra = getMemberAccountsInfra();
      if (memberInfra) {
        await trackMemberOperations(db, memberInfra.bundler, { log });
      }
      if (chain && config.profileOrigin) {
        await processCertificationEvents(db, chain, {
          profileOrigin: config.profileOrigin,
          log,
        });
        await processExperienceEvents(db, chain, {
          profileOrigin: config.profileOrigin,
          log,
        });
        await processMemberAccountEvents(db, chain, {
          profileOrigin: config.profileOrigin,
          log,
        });
        // Off: events queued before stay in the outbox and cost nothing.
        if (resourceVotesOnChainEnabled()) {
          await processResourceEvents(db, chain, {
            profileOrigin: config.profileOrigin,
            log,
          });
        }
        if (projectVotesOnChainEnabled()) {
          await processProjectEvents(db, chain, {
            profileOrigin: config.profileOrigin,
            log,
          });
          await processProjectContributorEvents(db, chain, {
            profileOrigin: config.profileOrigin,
            log,
          });
        }
        if (topUps && Date.now() - toppedUpAt >= TOP_UP_INTERVAL_MS) {
          toppedUpAt = Date.now();
          await topUpMemberAccounts(db, chain, { config: topUps, log });
        }
        if (Date.now() - balanceCheckedAt >= BALANCE_REFRESH_MS) {
          balanceCheckedAt = Date.now();
          await refreshOperatorBalance(chain, log);
        }
      }
    } catch (err) {
      log("intuition_publisher_error", {
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      running = false;
    }
  };

  void tick();
  const timer = setInterval(() => {
    void tick();
  }, config.publisherPollMs);
  timer.unref?.();

  return {
    stop: () => clearInterval(timer),
  };
}
