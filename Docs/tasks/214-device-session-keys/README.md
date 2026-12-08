# Issue #214: Member accounts, device session keys

**Issue:** https://github.com/AllAboard-THP/All-Aboard/issues/214

## Goal

One passkey prompt per device every 30 days, instead of one per vote ([ADR 0011](../../adr/0011-member-smart-accounts.md) §3a). Each device gets a secp256k1 session key that stays in the browser. The key is installed on the member's Kernel account as a permission, which on-chain policies limit.

## Files in this folder

| File | Role |
|------|------|
| `README.md` | This note: flow, encodings, data model, checks |

## Flow

1. **Before the click.** When something is waiting to be signed and this browser has no usable key, the page:
   - generates a key in memory (`@noble/curves`);
   - sends only its address: `POST /me/session-keys`.

   The API fixes the policies and returns the EIP-712 `Enable` hash as a WebAuthn challenge. A new request replaces the member's unsigned one.
2. **One prompt.** The "Sign on Intuition" click calls `navigator.credentials.get` at once (Safari user gesture), then `POST /me/session-keys/:id/approve`. The API checks the assertion and stores the approval. The browser stores the key in IndexedDB.
3. **No prompt after that.** The page signs pending rows by itself:
   - `POST /me/member-signing/prepare { sessionKeyId }` returns a `digest`;
   - the key signs the digest;
   - `POST …/operations/:id/submit { signature }`.

   The key's first operation installs it on the account. This is Kernel *enable mode*: the passkey's approval rides in the signature, batched with the pending rows. After that, operations use default mode, with a signature of `0xff ‖ ecdsa`. Each operation signs up to 10 rows, and new +1s are signed as soon as they are given.
4. **Removal.** In the account card, "Devices that sign on Intuition":
   - a key never installed is removed at once;
   - an installed key needs two clicks. The first builds a `uninstallValidation` operation; the second asks for the passkey. The key is `revoked` when the receipt arrives.

   Logging out deletes the key from the browser.

| What | Signer |
|------|--------|
| +1s and their withdrawals (resource votes in #216) | Session key, no prompt |
| Rows a key may not sign (mission validations, deposits above the cap) | Passkey prompt (#213 flow) |
| Approving a key, removing a device | Passkey prompt |

A key is not usable in these cases; the next prompt then approves a new one:
- it expires in less than an hour;
- its quota is used up;
- it is revoked;
- its approval is stale, because another install changed `Kernel.currentNonce()`.

Until then, the row stays "not signed yet".

## Policies (one permission per device)

| Policy | Contract (testnet) | Rule |
|--------|--------------------|------|
| Call policy 0.0.5 | `0x85770b90…EaDd2` | MultiVault only; `deposit` with receiver = the account and value ≤ `AA_ATTESTATION_DEPOSIT`; `redeem` with receiver = the account, no value. A batch is checked call by call |
| Timestamp | `0xB9f8f524…E20F` | Valid until approval + 30 days |
| Rate limit | `0xf63d4139…6873` | `AA_SESSION_KEY_QUOTA` operations over the key's life (default 100, no reset) |
| ECDSA signer | `0x6A6F069E…D4FF` | The browser key's address |

## Encodings (`packages/blockchain/src/session-keys.ts`)

They follow `@zerodev/sdk` 5.5 and `@zerodev/permissions` 5.6, as used in the spike. Golden tests replay the spike's session-key operations, read back from testnet: the enable transaction `0x3c4b…540b` and the redeem `0xff51…e210`. The tests check, byte for byte:
- the install data;
- the permission id (`0x095a3e4a`);
- the nonce keys (`0x01 | 0x02 | permissionId | key`, then `0x00 | …`);
- the `Enable` hash the passkey signed (Kernel domain "Kernel" 0.3.3, nonce 1);
- the session key's EIP-191 signature;
- the full signatures as sent;
- the uninstall call.

The browser's signature matches viem byte for byte (`apps/web/tests/device-key.test.ts`).

## Data model (migration `0023_member_session_keys`)

- `member_session_keys`: address, permission id, policy limits (`deposit_cap_wei`, `valid_until`, `quota`), `used`, `kernel_nonce`, `enable_hash`, `enable_signature` (deleted on revocation), `status` (`pending_approval`, `approved`, `active`, `revoking`, `revoked`), `label`, timestamps. No private key.
- `member_user_operations` gains:
  - `session_key_id`;
  - `enables_session_key`;
  - `purpose` (`attest` or `revoke_session_key`).

  The paymaster policy sponsors a removal only when it is exactly the uninstall call of that device.

## Acceptance

- [x] One prompt, then several votes with no prompt, in a real browser (manual, below). Done on dev on 2026-12-07, steps 1–5, after #228 and #231.
- [x] Out-of-policy calls refused on-chain: other receiver, value above the cap, and quota used up. Checked on testnet with `pnpm --filter api aa:session-key-check <account> <permissionId>`, against the spike account's installed key; read-only, nothing sent. After expiry, the timestamp policy's validation window makes the EntryPoint reject the operation (`AA22`); the script prints the window. The spike's refused operations are in [#205](../205-member-accounts-spike/README.md#session-keys-2026-11-29).
- [x] Logout deletes the key (`app-shell-user-menu.test.tsx`); removing a device uninstalls it (`session-keys.test.ts`, then on testnet below)
- [x] `pnpm verify`

### Testnet check (manual)

1. With member signing on (see the [#213 note](../213-member-signing-flow/README.md#testnet-check-manual)), give a +1, then click "Sign on Intuition": one passkey prompt.
2. Explorer: the operation's nonce key starts with `0x01 02`, which is enable mode. The account now lists the permission: `pnpm --filter api aa:session-key-check <account> <permissionId>` shows "allowed" for deposits.
3. Give two more +1s: they are signed with no prompt, in one operation.
4. Remove the device in the account card: one passkey prompt. Then the check script shows the rate limit and timestamp policies refusing; an operation must pass every policy, so the key can sign nothing. The call policy still answers "allowed": its uninstall does not clear its rules.
5. Log out and log in again: the next +1 asks for the passkey once more.

## Follow-up: owner passkey revoked during the testnet check (2026-12-07)

At step 4 of the testnet check, "Revoke" was clicked in the **Passkeys** list instead of "Remove" in the devices list. That deleted the owner passkey with no confirmation. The API then created a new account from the other P-256 passkey (ADR 0011 §6). The device's permission stayed installed on the old account, and the list kept showing a device that could no longer sign or be removed. Fix (`fix/214-device-removal-ux`):

- Revoking a passkey takes two clicks. The first click shows what is lost; for the owner passkey, it warns that a new account replaces the old one.
- `GET /me/session-keys` and the live-key limit only count the current account's keys. Signing already ignored the others.

The old account's permission stays installed on-chain. Nothing can use it: its private key was deleted from the browser, and the API prepares no operation for that account.

## Follow-up: +1 stuck on "not ready yet" (2026-12-07)

A new +1 can only be signed once the operator has created its term, about a minute later (ADR 0011 §2). Until then, the prompt said "Intuition is not ready yet" and never asked again, so the +1 stayed unsigned until the page was reloaded. The prompt now starts over every 5 seconds while nothing is signable: with the device key when there is one, else with the passkey (`WAITING_RETRY_MS` in `member-signing-prompt.tsx`).

## Not in this issue

- Resource votes on member accounts (#216). They only need `resource_vote` in `SESSION_KEY_SOURCES`.
- A non-extractable WebCrypto P-256 key with ZeroDev's WebAuthn signer: not deployed on Intuition (ADR 0011 §3a).
- Mainnet deployment of the permission contracts (#217).
