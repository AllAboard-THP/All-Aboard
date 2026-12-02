# Issue #213: Member accounts, signing flow

**Issue:** https://github.com/AllAboard-THP/All-Aboard/issues/213

## Goal

Members sign their own attestations on Intuition ([ADR 0011](../../adr/0011-member-smart-accounts.md) §3 and §4). The API prepares the user operation, the browser signs its hash with the member's passkey, and the API sends it to the bundler. Skill +1s are the first feature on this flow. Resource votes follow in #216.

## Files in this folder

| File | Role |
|------|------|
| `README.md` | This note: flow, data model, paymaster policy, testnet checklist |

## Flow

1. **The member acts.** Giving a +1 writes the certification and a `member_attestations` row (`deposit`, `pending`) in one transaction. The +1 counts in the app at once. Withdrawing cancels the row if it was never signed. If it was signed, withdrawing queues a `redeem` on the account that holds the position.
2. **Prepare, before the click.** As soon as something is pending, the web app calls `POST /me/member-signing/prepare`. The API:
   - selects up to 10 pending rows it can sign now: the term exists on-chain (the operator creates it, ADR 0011 §2), the sponsored balance covers the deposits, and a redeem has shares;
   - builds one Kernel `execute` (single call or batch), with the factory call if the account is not deployed yet;
   - gets fees from Alto (`pimlico_getUserOperationGasPrice`) and gas limits from `eth_estimateUserOperationGas`, using placeholder passkey and paymaster signatures; then adds margins;
   - runs the **paymaster policy** and signs `paymasterData`;
   - stores the operation (`member_user_operations`, `prepared`) and returns only its hash, the WebAuthn challenge and the owner passkey id.
   A prepared operation is reused while more than 3 minutes of its 10-minute sponsorship window remain. The web app rebuilds it 1 minute before it ends.
3. **Sign.** The click calls `navigator.credentials.get` directly, with no network call before it. Safari only shows the prompt inside a user gesture. A cancelled prompt sends nothing, and the rows stay "not signed yet".
4. **Submit.** `POST /me/member-signing/operations/:id/submit` with the assertion. The API checks it, then sends the operation:
   - the credential is the account's owner passkey;
   - the challenge is the operation hash;
   - the assertion verifies off-chain (`verifyAuthenticationResponse`, origin, RP id, user verification);
   - it encodes the signature for the passkey validator (RIP-7212 precompile).
   The rows move to `submitted` **before** the send. A withdrawal racing the click then queues a redeem, instead of cancelling a deposit that is about to land. If Alto refuses the operation, the rows go back to `pending`.
5. **Receipt.** The outbox poller (`trackMemberOperations`) reads receipts:
   - **success:** the operation becomes `confirmed` with `tx_hash` and `published_at`, the rows become `confirmed`, and `member_accounts.deployed_at` is set;
   - **revert:** `failed`, and a redeem queued behind a failed deposit is cancelled;
   - **no receipt after the sponsorship expired:** the operation is lost and the rows go back to `pending`.

No viem, bundler or key in `apps/web`: only `@simplewebauthn/browser` and the BFF routes under `/api/me/member-signing`.

## Data model (migration `0022_member_signing`)

| Table | Role |
|-------|------|
| `member_attestations` | One MultiVault action to sign per product row: `action` (`deposit` / `redeem`), `source_type` + `source_id` (`certification` for now), `term_id`, `curve_id`, `assets_wei` (deposit only), `status` (`pending`, `submitted`, `confirmed`, `failed`, `cancelled`), `account_id`, `operation_id` |
| `member_user_operations` | One built operation: `user_op` (unsigned, with paymaster data), `user_op_hash`, `attestation_ids`, `valid_until`, `status` (`prepared`, `submitting`, `submitted`, `confirmed`, `failed`, `superseded`), `signer_address`, `signer_credential_id`, `signed_at`, `tx_hash`, `published_at` |

ADR 0011 §8 said attestation rows would gain these columns. Two tables were chosen because one +1 can need a deposit then a redeem, and one operation batches rows of several features (votes in #216).

## Paymaster policy

`assertSponsorable` (`apps/api/src/intuition/member-accounts/sponsorship.ts`) runs right before every paymaster signature. The API builds the operation from the rows itself, so this check is a second line of defence. It refuses unless all of these hold:

- the sender is the member's account in Postgres, and the factory, if any, is the Kernel v3.3 factory;
- the call data is `Kernel.execute`, with exactly one call per row, in order;
- each call targets the MultiVault and is `deposit` or `redeem`, with receiver = sender;
- term, curve and amount match the row (deposit value = `assets_wei`; redeem shares = the shares read when the operation was built, no value);
- each row is `pending` and belongs to this account.

Tests: `signing.test.ts`, "paymaster policy" (no row, other term, amount or curve, extra call, plain transfer, other contract, other receiver, other sender, raw bytes).

## Configuration

Member signing is on when the member-account infrastructure is on (`AA_BUNDLER_URL`, `AA_PAYMASTER_ADDRESS`, `AA_PAYMASTER_SIGNER_PRIVATE_KEY`) and `INTUITION_PROFILE_ORIGIN` (or `WEB_APP_URL`) is set. `AA_ATTESTATION_DEPOSIT` sets the deposit (default `0.01` tTRUST). Off: +1s stay Postgres-only and the operator publisher works as before.

## Acceptance

- [ ] Sponsored deposit and redeem signed by a real passkey through the app on testnet (manual, see below)
- [x] Paymaster refuses an operation that matches no row (`signing.test.ts`)
- [x] Several pending rows signed in one operation (`signing.test.ts`, simulated P-256 passkey with real WebAuthn assertion format)
- [ ] **Before the beta opens to Apple users:** tested on a real iPhone (Safari, iCloud Keychain)
- [x] `pnpm verify`

### Testnet check (manual)

1. Run Alto and set the `AA_*` variables ([runbook](../../deployment/runbooks/member-accounts-bundler.md)), the operator key, and `INTUITION_PROFILE_ORIGIN`.
2. Member A registers a P-256 passkey. Wait until their account is linked (`/me/member-account`) and topped up.
3. A gives a +1 to member B who helped them. The +1 shows at once. Once the operator has published the +1 triples, "Sign on Intuition" appears on B's profile and in A's profile settings.
4. Click it and approve the passkey. Check the operation in the explorer: sender = A's account, `deposit` on `(claim) attestedBy (A)`, gas paid by the paymaster. The first one also deploys the account.
5. Give two more +1s, then sign: one prompt, one operation with two calls.
6. Withdraw a signed +1, then sign: `redeem` of the position back to the account.
7. Cancel a prompt: the count stays "not signed yet" and the button comes back.

## Not in this issue

- Device session keys (one prompt per device, #214).
- Resource votes on member accounts (#216).
- Showing "signed by the member" on the +1 proof page, and co-signing past +1s (ADR 0011 §7 step 3).
- Adding a second passkey to an account on-chain: only the owner passkey signs (ADR 0011 §6).
