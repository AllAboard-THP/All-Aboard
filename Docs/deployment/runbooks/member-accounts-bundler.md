# Runbook: member-account paymaster and bundler (testnet)

Infrastructure of [ADR 0011](../../adr/0011-member-smart-accounts.md) §4 and §5, issue [#211](https://github.com/AllAboard-THP/All-Aboard/issues/211): a **verifying paymaster** that pays the gas of member operations, and a self-hosted **Alto bundler**. Testnet (chain 13579) only. Spike numbers and the bundler incident: [spike #205](../../tasks/205-member-accounts-spike/README.md).

Nothing here is secret. Keys live in Dokploy (API, Alto) or on the operator's workstation (deployer), never in the repository.

## Keys and wallets

| Role | Where the key lives | Funds |
| --- | --- | --- |
| Deployer | Workstation only (`AA_DEPLOYER_PRIVATE_KEY`) | Pays the paymaster deploy and every deposit or top-up |
| Paymaster verifying signer | API env `AA_PAYMASTER_SIGNER_PRIVATE_KEY` | None. Signs sponsorship only |
| Alto executor | Alto env `ALTO_EXECUTOR_PRIVATE_KEYS`, `ALTO_UTILITY_PRIVATE_KEY` | Pays the `handleOps` transactions, refunded by the EntryPoint |

Three different keys. The certification operator key (`INTUITION_PUBLISHER_PRIVATE_KEY`) is not reused.

## 1. Deploy the paymaster

From the repository root, with the deployer funded on testnet:

```bash
export AA_DEPLOYER_PRIVATE_KEY=0x…            # workstation only
export AA_PAYMASTER_SIGNER_ADDRESS=0x…        # address of the API signer key
pnpm --filter api aa:paymaster deploy         # dry run: prints the plan
pnpm --filter api aa:paymaster deploy --yes   # deploys, deposits 0.3 tTRUST
```

Note the address it prints: `AA_PAYMASTER_ADDRESS`. Check with `pnpm --filter api aa:paymaster status`.

## 2. Alto on Dokploy

Application in the dev environment, same project as the API:

| Setting | Value |
| --- | --- |
| Build | `dockerfile`, path `infra/docker/Dockerfile.alto`, context `.` |
| Port | `4337`, internal only (no public domain) |
| Env | `ALTO_EXECUTOR_PRIVATE_KEYS`, `ALTO_UTILITY_PRIVATE_KEY` (executor key), `ALTO_HEALTH_API_URL` (internal API URL, e.g. `http://<api-service>:4000`) |

The image sets the rest (`ALTO_RPC_URL`, EntryPoint v0.7, `--chain-type arbitrum`, `--safe-mode false`, simulations contract). Fund the executor:

```bash
export AA_BUNDLER_EXECUTOR_ADDRESS=0x…
pnpm --filter api aa:paymaster fund-executor 0.3 --yes
```

## 3. API env

`AA_BUNDLER_URL=http://<alto-service>:4337/rpc`, `AA_PAYMASTER_ADDRESS`, `AA_PAYMASTER_SIGNER_PRIVATE_KEY`, `AA_BUNDLER_EXECUTOR_ADDRESS`. See [environment variables](../environment-variables.md). On start the API logs `member-accounts: on (paymaster …, signer …)`.

## 4. Health and the stuck bundler

`GET /health` on the API shows:

```json
"memberAccounts": { "bundler": "ok", "pending": 0, "stuckOpSubmittedAt": null, "lowExecutorBalance": false, "lowPaymasterDeposit": false }
```

| `bundler` | Meaning |
| --- | --- |
| `ok` | Every operation sent got a receipt within `AA_BUNDLER_STUCK_AFTER_MS` (60 s) |
| `stuck` | At least one did not. `stuckOpSubmittedAt` is the send time of the newest one |
| `unreachable` | Alto does not answer `eth_chainId` |
| `unknown` | No check yet |

In the spike, Alto once accepted operations and never bundled them, with no error; a restart fixed it. The image's healthcheck (`infra/docker/alto-healthcheck.mjs`) marks the container **unhealthy** when Alto does not answer, or when `/health` reports a stuck operation sent **after** this container started. Dokploy runs applications as Swarm services, which replace unhealthy tasks, so the bundler restarts on its own; operations sent before the restart no longer count against it. An unreachable API never marks Alto unhealthy. Operations without receipt after 10 minutes are dropped and logged (`member-accounts: user operation … lost`).

Tested locally on 2026-12-01: healthy at start, unhealthy two checks after a reported stuck operation, healthy again after restart.

**Low balances**: `lowExecutorBalance` or `lowPaymasterDeposit` true (under 0.1 tTRUST) → top up with `fund-executor` or `deposit <amount> --yes`.

## 5. Member accounts, profile links and top-ups (#212)

- **Address**: computed in Postgres (`member_accounts`) from the member's newest P-256 passkey, after a passkey registration or login, or when the profile page reads `GET /me/member-account`. Deployed by the member's first operation, not before. Members with only an RS256/EdDSA passkey, or Google sign-in only, see "add a passkey" on their profile. New passkeys are ES256 only.
- **Profile link**: the certification publisher (operator key) creates the account atom and `(person) linkedAccount (account)`, and the `linkedAccount` predicate atom if the network lacks it. Event `member_account.created` in the outbox; retries with the same backoff as certifications. Logs: `member_account_linked`, `member_account_link_error`.
- **Top-ups**: every 10 minutes, the operator sends TRUST to each current, linked account under `AA_ACCOUNT_TOP_UP_BELOW` (0.05) to bring it back to `AA_ACCOUNT_TOP_UP_TARGET` (0.2), at most 20 accounts per run. Only when member accounts are on (bundler and paymaster set). Each transfer is a row in `member_account_top_ups`. Logs: `member_account_topped_up`, `member_account_top_up_error`, `member_account_top_up_capped`. The operator balance alert (`lowBalance` in `/health`) covers these transfers too.
- **Lost or deleted owner passkey**: the account keeps its row with `owner_credential_id` null and gets no more top-ups. The member's next P-256 passkey gives a new account and a new link; the old link stays on-chain and the profile lists it.
