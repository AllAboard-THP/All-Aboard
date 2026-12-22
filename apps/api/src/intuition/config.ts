export type IntuitionConfig = {
  /** RPC for the certification publisher; defaults to the testnet public RPC. */
  rpcUrl: string | null;
  /** Intuition Core write key (`ik_…`). Never a wallet private key. */
  apiKey: string | null;
  graphqlUrl: string | null;
  /** Chain id; only testnet `13579` is accepted (ADR 0009 §1). */
  networkId: string | null;
  /** MultiVault override; unset uses the address the hosted testnet indexer tracks. */
  multiVaultAddress: string | null;
  /**
   * Operator wallet key that signs certification writes. Never logged, API only.
   * Unset: the certification publisher stays off and events wait in the outbox.
   */
  publisherPrivateKey: string | null;
  /** Web origin used in person atoms, e.g. `https://dev.allaboard.fr`. */
  profileOrigin: string | null;
  publisherEnabled: boolean;
  publisherPollMs: number;
};

/**
 * Resource votes on Intuition (ADR 0011 §2b, #216): the operator creates each
 * published resource's terms and members' votes become deposits. Off by
 * default (decided 2026-12-18): nothing reads these votes on-chain yet, and
 * each resource costs the operator about 0.3 tTRUST. Votes keep working in
 * Postgres either way. `INTUITION_RESOURCE_VOTES_ENABLED=true` turns it on.
 */
export function resourceVotesOnChainEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.INTUITION_RESOURCE_VOTES_ENABLED?.trim() === "true";
}

/**
 * Project +1s on Intuition (ADR 0011 §2c): the operator creates a project's
 * terms at its first +1 and members' +1s become deposits. On by default
 * (decided 2026-12-19): a project +1 is part of the profile CV, like a skill
 * +1. `INTUITION_PROJECT_VOTES_ENABLED=false` keeps them in Postgres only.
 */
export function projectVotesOnChainEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.INTUITION_PROJECT_VOTES_ENABLED?.trim() !== "false";
}

export function loadIntuitionConfig(
  env: NodeJS.ProcessEnv = process.env,
): IntuitionConfig {
  const pollRaw = env.INTUITION_PUBLISHER_POLL_MS?.trim();
  const pollMs = pollRaw ? Number(pollRaw) : 5_000;
  return {
    rpcUrl: env.INTUITION_RPC_URL?.trim() || null,
    apiKey: env.INTUITION_API_KEY?.trim() || null,
    graphqlUrl: env.INTUITION_GRAPHQL_URL?.trim() || null,
    networkId: env.INTUITION_NETWORK_ID?.trim() || null,
    multiVaultAddress: env.INTUITION_MULTIVAULT_ADDRESS?.trim() || null,
    publisherPrivateKey: env.INTUITION_PUBLISHER_PRIVATE_KEY?.trim() || null,
    profileOrigin:
      env.INTUITION_PROFILE_ORIGIN?.trim() || env.WEB_APP_URL?.trim() || null,
    publisherEnabled: env.INTUITION_PUBLISHER_ENABLED !== "false",
    publisherPollMs: Number.isFinite(pollMs) && pollMs > 0 ? pollMs : 5_000,
  };
}
