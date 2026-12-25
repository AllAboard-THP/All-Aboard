# ADR 0012 — Optional wallet link on the profile

## Status

Proposed — 2026-12-25. No code yet.

Extends [ADR 0011](0011-member-smart-accounts.md) §2a (profile-to-account link). Nothing in ADR 0011 changes: members sign with their passkey-owned smart account, and All-Aboard pays.

## Context

All-Aboard is mostly for beginners. ADR 0011 therefore hides the chain: each member gets a smart account owned by their passkey, All-Aboard pays gas and deposits, and nobody needs a wallet or crypto.

Some members already have a wallet, often with a public history (projects, contributions, Intuition positions). They have no way to show on All-Aboard that it is theirs.

"Supporting wallets" can mean three things:

| Option | What the member does | Who pays | Work |
| --- | --- | --- | --- |
| **A. Link** | Proves the wallet is theirs; the profile shows it. Still signs +1s with the passkey | All-Aboard | Small |
| **B. Sign with it** | The wallet owns their smart account instead of the passkey | All-Aboard | Medium |
| **C. Transact from it** | Sends deposits from the wallet itself | The member, in TRUST | Large: a second pipeline |

## Decision

### 1. Option A only, opt-in, out of the way of beginners

- The passkey account of ADR 0011 stays the default and the only signer.
- A member can link **one** external wallet to their profile. Replacing it means unlinking the old one first.
- The entry point is an "Advanced" section, closed by default, in the profile settings. Onboarding, +1s, votes and signing prompts never mention wallets.

### 2. What a linked wallet does, and does not do

| A linked wallet… | |
| --- | --- |
| Appears on the public profile as verified | Yes |
| Signs +1s, votes or mission validations | No |
| Signs the member in | No. Login stays passkey ([ADR 0006](0006-authentication-passkeys.md)) and Google ([ADR 0007](0007-oauth-google-sso.md)) |
| Recovers a lost account | No |
| Receives TRUST or sponsored gas from All-Aboard | No. Anyone can move funds out of their own wallet, so sponsoring it would be giving money away |
| Changes eligibility, a score or the weight of a vote | No. Its balance and its own Intuition positions are not counted |

**One member, one voice** holds because the smart account stays the only signer.

### 3. Proof of ownership: one signed message, no transaction

The member signs an [EIP-4361](https://eips.ethereum.org/EIPS/eip-4361) message. It is free and moves nothing. The standard requires wallets to check that the site asking matches the domain in the message, which protects against phishing. A plain text message has no such check.

1. The browser finds installed wallets ([EIP-6963](https://eips.ethereum.org/EIPS/eip-6963)) and asks the chosen one for its address.
2. The API builds the whole message, stores it for 5 minutes against the signed-in member, and returns it.
3. The wallet signs it (`personal_sign`).
4. The API checks the signature against **its stored copy**, never a message sent back by the browser. It deletes the challenge, then saves the link.

| Message field | Value |
| --- | --- |
| `domain`, `uri` | The web origin of the environment |
| `statement` | `Show this wallet on my All-Aboard profile. This is free and gives no access to my funds.` |
| `nonce`, `expiration-time` | Random, single use, 5 minutes |
| `chain-id` | `1`. The format requires it; an EOA signature does not depend on it, and the member does not switch network. To check with MetaMask and Rabby in slice 1 |
| `resources` | The member's person atom URL (`<origin>/u/<uuid>`) |

- **The profile URL is inside the signed message**, so the proof ties this wallet to this member. The profile links to the message and signature: anyone can check them without trusting All-Aboard.
- **Statement in English only.** The format does not allow accented characters. The screen before it explains the step in the member's language.
- **Ordinary wallets (EOA) only.** Their signature is checked offline with viem, already in the API. Contract wallets such as Safe need a call to the chain they live on (ERC-1271): not now.

### 4. Data model: a separate `linked_wallets` table

- `id`, `user_id` (unique, deleted with the user), `address` (unique, EIP-55 checksum), `message`, `signature`, `verified_at`.
- An address belongs to one member at a time. A second member who proves the same address gets `wallet_already_linked`.
- **Not in `member_accounts`.** That table feeds the choice of the signing account and the operator's top-ups. A wallet stored there could be picked as a signer or receive sponsored TRUST after a small mistake in a query.

### 5. Privacy: consent before, unlink after

Linking a wallet to a named profile lets anyone read its balance and its whole history. The screen says so in plain words before the wallet opens, and suggests using a wallet the member is happy to make public.

Unlinking deletes the row and removes the wallet from the profile at once. Someone who copied the proof before that keeps it.

### 6. Writing the link on Intuition: a later slice, off by default

Slice 1 stays in Postgres, so it can be undone. The on-chain link reuses ADR 0011 §2a, `(person atom) linkedAccount (account atom)`, which already allows several addresses per person. It waits for two reasons:

- **It cannot be erased.** A wallet has the same address on every EVM network, so publishing on testnet exposes the member's real wallet for good, while no app reads the link there.
- **The triple alone proves little.** Anyone can create `(person) linkedAccount (any address)` on Intuition.

When it is built:

- **Separate consent**, with a fresh passkey prompt before the operator creates anything. Linking on the profile never publishes by itself.
- **The member's smart account deposits on the triple**, as ADR 0011 §2 plans for every profile link (not built yet). Readers should ignore links without that deposit.
- **Cost:** about 0.2 TRUST per link for the operator (0.1 for the account atom, 0.1 for the triple). At most 3 publications per member, ever, so that linking and unlinking cannot drain the operator.
- **After unlinking**, the triple stays on-chain as history, and the app says so. The member's deposit is redeemed.
- **Flag:** `INTUITION_WALLET_LINK_ENABLED`, default off. Turning it on is part of the mainnet decision ([#217](https://github.com/AllAboard-THP/All-Aboard/issues/217)).

### 7. Rollout

| Slice | Contents | When |
| --- | --- | --- |
| 1 | Link, show on the profile, public proof, unlink | Once this ADR is accepted |
| 2 | Publish the link on Intuition (section 6) | With mainnet, or when another app reads these links |
| Not planned | Option B, sign with the wallet | If members ask for it: new ADR and spike |

### 8. Code placement

- **`apps/api`**: challenge, verification (`viem/siwe` and `verifyMessage`), `linked_wallets`, routes under `/me/wallet`, wallet on the public profile response. Attempts are limited per member in the route, as for skill +1s.
- **`apps/web`**: the "Advanced" section and two calls to the browser wallet (address, signature). No viem or wallet library, as in ADR 0011 §8.
- **`packages/blockchain`**: nothing in slice 1. Slice 2 reuses `linkedAccountTriple`.

## Consequences

- **Positive:**
  - Experienced members can show their on-chain history; beginners see no difference.
  - No new cost, key or infrastructure in slice 1, and it can be undone.
  - The proof can be checked by anyone, without trusting All-Aboard.
- **Negative:**
  - Attestations still come from the smart account address, not from the member's own wallet. Some experienced members will expect the opposite, so the screen has to say it.
  - The format starts with "wants you to sign in with your Ethereum account", a fixed text, although the wallet is not a login here.
  - Mostly desktop. On a phone, it only works inside a wallet's own browser, where passkeys may not work.
- **Risks:**
  - **Stolen session:** an attacker could link their own wallet to a member's profile. It gives no rights and no money, but it misleads readers. The settings show the wallet and the date it was linked, unlinking takes one click, and slice 2 asks for the passkey.
  - **Scams:** a public wallet attracts them. All-Aboard never asks for a transaction or a seed phrase, and the screen says so.

## Alternatives not chosen

| Alternative | Why not |
| --- | --- |
| Option B now: the wallet owns the smart account | Payment would not change, but signing only accepts passkeys today and device keys would need a wallet approval. The wallet gives a different account address, so switching starts a new account. ZeroDev's ECDSA validator (`0x845ADb2C711129d4f3966735eD98a9F09fC4cE57`) has code on testnet and none on mainnet (checked 2026-12-25); never tested here |
| Option C: transactions from the wallet | A second pipeline to build and keep (network switch, receipts, refusals), for few members who would also have to buy TRUST. ADR 0011 already rejected it |
| Wallet login | Two ways to lose or steal an account, for no gain to beginners |
| Typing an address with no signature | Anyone could claim a famous wallet |
| Proof by a small transfer | Costs money and gas, and teaches a gesture that scams use |
| WalletConnect, or a wallet kit | Adds a third-party relay and a large dependency for an advanced option. Reconsider if members ask for mobile |

## Open questions

1. **Vote weight.** [resource-votes.md](../product/resource-votes.md#decisions-2026-11-26) rows 8 and 9 still say a member can deposit more of their own TRUST to weigh more. ADR 0011 says no voluntary deposit, one member, one vote, and this ADR follows it. Proposal: correct those two rows.
2. **One wallet or several?** This ADR says one, to keep the screen simple. The graph shape allows more later.

## Links

- Previous decisions: [ADR 0006](0006-authentication-passkeys.md), [ADR 0007](0007-oauth-google-sso.md), [ADR 0009](0009-certifications-intuition.md), [ADR 0011](0011-member-smart-accounts.md)
- Product: [certifications.md](../product/certifications.md), [resource-votes.md](../product/resource-votes.md)
- Epic: [#218](https://github.com/AllAboard-THP/All-Aboard/issues/218)
- Standards: [EIP-4361](https://eips.ethereum.org/EIPS/eip-4361), [EIP-6963](https://eips.ethereum.org/EIPS/eip-6963), [ERC-1271](https://eips.ethereum.org/EIPS/eip-1271), [EIP-55](https://eips.ethereum.org/EIPS/eip-55)
