# ADR 0011 — Member smart accounts: members sign their attestations

## Status

Accepted — 2026-12-01. Proposed 2026-11-26. Spike [#205](https://github.com/AllAboard-THP/All-Aboard/issues/205): on-chain part done on testnet the same day ([results](../tasks/205-member-accounts-spike/README.md#results-2026-11-26)). Browser test with Windows Hello and session keys (section 3a) done on 2026-11-29; Android phone with a synced passkey done on 2026-11-30. Profile-link predicate and mainnet deployment path settled on 2026-12-01 (sections 2a and 9). The Safari (iCloud Keychain) test, first deferred to the beta, passed on a real iPhone (reported 2026-12-17, [#232](../tasks/232-signing-ux/README.md#iphone-checklist-manual-dev)); adding a passkey from a Google-only account is still to test. Nothing on-chain blocks acceptance any more.

Revises the signer decision of [ADR 0009](0009-certifications-intuition.md) §1 ("Users sign nothing"). The rest of ADR 0009 (graph shape, comment off-chain, Postgres as product source of truth, outbox) stays. Applies to skill +1s ([certifications.md](../product/certifications.md)), mission validations ([ADR 0010](0010-experience-certifications-missions.md)), resource votes ([resource-votes.md](../product/resource-votes.md)) and project +1s ([projects.md](../product/projects.md), section 2c).

## Context

The product goal is a CV **validated by the tech community**, readable by other apps on Intuition. Today every claim is signed by one operator wallet owned by All-Aboard (ADR 0009). On-chain, that proves "All-Aboard recorded that this peer attested", not "this peer attested":

- Another app cannot weigh an attestation by who gave it: every deposit comes from the same address.
- The CV is only as credible as All-Aboard. If All-Aboard disappears or its key leaks, the claims lose their only guarantee.
- All-Aboard is the author, legally and technically, of every claim.
- Costs, the hot key and the single nonce all grow with usage.

Product decisions of 2026-11-26 ([resource-votes.md](../product/resource-votes.md)): members sign their own attestations; **All-Aboard pays** gas and a fixed base deposit; one member, one vote; no voluntary deposit; members never buy TRUST.

### Facts checked on 2026-11-26

Intuition Network is an Arbitrum Orbit L3 that settles to Base, with a single sequencer and no public mempool ([Immunefi scope](https://immunefi.com/bug-bounty/intuition/scope/)). Contract reads on both chains:

| Check | Testnet (13579) | Mainnet (1155) |
| --- | --- | --- |
| RIP-7212 P-256 precompile at `0x100`, valid signature | Returns `1` | Returns `1` |
| ERC-4337 EntryPoint v0.7 `0x0000000071727De22E5E9d8BAf0edAc6f37da032` | Deployed | Deployed |
| ERC-4337 EntryPoint v0.8 `0x4337084D9E255Ff0702461CF8895CE9E3b5Ff108` | Deployed | Deployed |
| EntryPoint v0.6 | Absent | Absent |
| Coinbase Smart Wallet factory v1.1 `0xBA5ED110eFDBa3D005bfC882d75358ACBbB85842` | Absent | Absent |
| ZeroDev Kernel v3.3 factory `0x2577507b78c2008Ff367261CB6285d44ba5eF2E9` and passkey validator 0.0.3 `0x7ab16Ff354AcB328452F1D445b3Ddee9a91e9e69` | Deployed | Absent |
| Arachnid deterministic deployer, CreateX | Deployed | Deployed |
| Safe singleton factory `0x914d7Fec6aaC8cd542e72Bca78B30650d45643d7` | Absent | Deployed |

So passkey signatures can be verified on-chain cheaply, and the EntryPoint is there. A passkey smart account (Kernel v3.3) is already deployed on testnet, not on mainnet. Coinbase Smart Wallet targets EntryPoint v0.6 only, which is absent. No bundler or paymaster service for these chains is known.

State of the repo:

| Piece | State |
| --- | --- |
| Passkeys | `webauthn_credentials` stores the public key. A unique index on `user_id` allows **one passkey per user**. Registration does not set `supportedAlgorithmIDs`, so the library default allows EdDSA and RS256 as well as ES256 (P-256) |
| Google sign-in | [ADR 0007](0007-oauth-google-sso.md). A member can have **no passkey at all** |
| Operator publisher | `apps/api/src/intuition/`, one hot key, testnet only |
| Relying party id | Per environment (`dev.allaboard.fr`, `allaboard.fr`), so a passkey from dev does not work in production |

## Decision

### 1. One ERC-4337 smart account per member, owned by their passkeys

- Each member gets a smart account on Intuition. Its owners are the member's **P-256 passkeys**. The signature is checked through the RIP-7212 precompile.
- **All-Aboard is never an owner.** An All-Aboard owner could sign on the member's behalf, which brings back the problem this ADR solves.
- The address is **counterfactual**: computed from the passkey public key before any deployment, stored in Postgres, deployed with the member's first operation.
- **Implementation: ZeroDev Kernel v3.3 with the passkey (WebAuthn) validator 0.0.3, EntryPoint v0.7** (open source, audited, modular validators, `@zerodev/sdk` and `@zerodev/passkey-validator` on viem). Already deployed on testnet; on mainnet, All-Aboard deploys the same bytecode through the deterministic deployer (path to confirm). The SDK must be told that Intuition has the RIP-7212 precompile, otherwise it verifies in Solidity (about 330,000 more gas per operation, measured). Coinbase Smart Wallet was the first choice but needs EntryPoint v0.6, absent on Intuition.
- **Login does not change.** The account is a signer behind the passkey, not a way to sign in.
- **One account per environment**, because passkeys are bound to the relying party id. Testnet accounts and mainnet accounts are separate anyway.

### 2. Who creates terms, who signs the attestation

Creating an atom or triple costs the protocol fee; depositing on it is what says "I stand behind this". The split:

| Action | Signer | Payer |
| --- | --- | --- |
| Create shared atoms and triples (person, skill, resource, mission, claims, nested `attestedBy` triples) | Operator, as in ADR 0009 | All-Aboard |
| **Attest**: fixed deposit on the claim or nested triple | **Member's smart account** | All-Aboard (gas by paymaster, deposit by sponsored balance) |
| Withdraw: redeem the position | Member's smart account | All-Aboard (gas) |
| Link the profile to the account: `(person atom) linkedAccount (account atom)` (section 2a) | Operator creates it, the member deposits on it | All-Aboard |

The proof becomes "this address, controlled by this member's passkey, deposited on this claim", and the profile-to-account link says which member owns the address. The operator keeps a role, but no longer as the author of the attestation.

### 2a. Profile-to-account link (decided 2026-12-01)

**Triple:** `(person atom) linkedAccount (account atom)`.

- **Predicate:** `linkedAccount` from `@0xintuition/predicates` (`@0xintuition/predicates/linkedAccount`), id `0xd8a32acc…2c6c`. Registry definition: "Connects the subject identity to one of its platform account atoms". Status `enshrined` and part of the launch set, unlike the `proposed` predicates of ADR 0009 and 0010. Category Metadata/Linking, not transitive, not symmetric.
- **Subject:** the person atom of ADR 0009 (`<origin>/u/<user uuid>`).
- **Object:** the account atom in the form the hosted indexer already recognises: the **EIP-55 checksummed address as a UTF-8 string**, for example `0xa1C45198aa0BcA7bd41904d33Cfba1d4dB91B3A9`. The indexer types such an atom `Account` and joins it to its `accounts` table, so a reader goes from the person to the address and from there to every position the account holds.
- **Atom id pitfall:** the bytes are the UTF-8 of the string. `calculateAtomId("0x…")` from `@0xintuition/ids` reads a hex-looking string as raw bytes and returns another id; pass `stringToHex(getAddress(address))`. A lowercase address is another atom too. Golden tests in `packages/blockchain` pin the id (checked against `MultiVault.calculateAtomId` on testnet).
- **Existence:** the `linkedAccount` atom exists on testnet and not on mainnet (checked 2026-12-01 with `isTermCreated`). The publisher creates it once per network if missing, as for `expertIn`.
- **Lost passkeys (section 6):** the new address gets its own `linkedAccount` triple; the old one stays on-chain. The profile lists every linked address.

Rejected:

- `sameAs`: symmetric and transitive, and says both atoms are the same entity. A person is not an address.
- An `EthereumAccount` JSON atom from `buildEthereumAccount` (`@0xintuition/primitives`): valid, but the indexer does not type it `Account` or join it to the account's positions, and it would be a second atom for the same address next to the one other apps use.
- `delegatedTo`: governance power, wrong meaning.

The authorship of a resource is created by the operator when the resource is published, and the author's account deposits on it. The approval is the mentor's statement; the deposit is the author's. Its shape is settled in section 2b; the author's deposit is not built yet.

### 2b. Resource terms (decided 2026-12-18, #216)

**Built, off by default (2026-12-18).** No app reads these votes on-chain yet, and each resource costs the operator about 0.3 tTRUST, so `INTUITION_RESOURCE_VOTES_ENABLED` is off: votes stay in Postgres, as in slice 1. Turn it on when another app or a proof page needs them. The shape below stays the decided one.

Members vote on resources (resource-votes.md) with a for / against pair of vaults. The spec named the claim `(resource) isUseful`, but a triple needs an object, and neither `isUseful` nor `authored` is in the `@0xintuition/predicates` registry.

| Product object | Atom / triple | Bytes or predicate |
| --- | --- | --- |
| Resource | Atom | `<origin>/r/<resource uuid>`, nothing else. The web app redirects it (308) to the resource page, as `/u` and `/m` |
| "Useful" | Atom | `DefinedTerm` `{"name":"useful","description":"The subject is worth reading or using for its topic"}`, id `0x9865793f…6207`, shared by every resource. The description keeps it apart from a skill called "useful" |
| What members vote on | Triple | `(resource) hasTag (useful)`. A +1 deposits in its vault, a -1 in its counter vault |
| Who wrote it | Triple | `(resource) authoredBy (author's person atom)` |

- **`hasTag`** (`enshrined`): "Assigns a reusable tag or keyword atom to the subject for filtering, clustering, and discovery". The for / against vaults then read "agrees / disagrees that this resource is useful".
- **`authoredBy`** (`proposed`, like the predicates of ADR 0009 and 0010): "The subject content was written or composed by the object actor". It keeps the resource as subject, so every term of a resource starts from its atom.
- **When:** the operator creates the atoms and both triples when a resource becomes `published` (mentor approval, or created by a mentor or admin). Resources published before #216 get them with their first vote. About 0.3 to 0.4 tTRUST per resource on testnet (two triples, the resource atom, the author's person atom if new).
- **Checked on testnet (2026-12-18):** the ids from `packages/blockchain` equal the MultiVault's `calculateAtomId`, `calculateTripleId` and `getCounterIdFromTripleId`. A deposit in the counter vault reverts with `MultiVault_HasCounterStake` while the same account holds shares in the claim, so switching a vote is a redeem then a deposit, in that order, in one batched operation (simulated: it passes; the reverse order reverts).

Rejected:

- `(All-Aboard) recommend (resource)`: the operator would be the subject of what members vote on.
- `like`, `endorse`, `vouchFor`: the voter would be the subject, one triple per voter, and the against vault would no longer mean "not useful".
- `createdBy` (`enshrined`): "originally created or brought into existence", meant for artefacts more than written content.

### 2c. Project terms (decided 2026-12-19)

Members give a +1 to another member's project ([projects.md](../product/projects.md)). Only a +1, no -1, so one vault is enough.

| Product object | Atom / triple | Bytes or predicate |
| --- | --- | --- |
| Project | Atom | `<origin>/p/<project uuid>`, nothing else. The web app redirects it (308) to the project page, as `/u`, `/m` and `/r` |
| Owner | Atom | Person atom of ADR 0009 (`<origin>/u/<uuid>`) |
| What members +1 | Triple | `(owner) contributedTo (project)`. A +1 deposits in its vault; a withdrawal redeems it |

- **`contributedTo`** is the predicate of mission experiences (ADR 0010 §2): "The subject actor made a meaningful contribution to the object project, work, or entity". A project and a mission then read the same way on the graph, and co-contributors can later get their own claim on the same project atom.
- **When:** the operator creates the project atom and the claim at the **first +1** (outbox event `project.terms_requested`), not when the project is created: any member can create projects, so creating terms up front would let anyone spend operator funds. About 0.2 tTRUST per project on testnet (the project atom and the claim), plus the owner's person atom the first time.
- **On by default** (decided 2026-12-19), unlike resource votes: a project +1 is part of the profile CV, like a skill +1. `INTUITION_PROJECT_VOTES_ENABLED=false` keeps them in Postgres only.
- **Session keys** sign project +1s (`project_vote`), with the same cap as skill +1s and resource votes.
- **Checked on testnet (2026-12-19, read-only):** `projectAtom` and the claim id equal the MultiVault's `calculateAtomId` and `calculateTripleId`.

**Co-contributors (built 2026-12-25, [projects.md](../product/projects.md) slice 11).** One more triple per person, `(co-contributor) contributedTo (project)`, on the same project atom:

- **When:** at the first +1 that includes them (outbox event `project_contributor.terms_requested`). Inviting or accepting costs nothing. Someone who left before the event is processed gets no claim. About 0.1 tTRUST per person and project, plus their person atom the first time.
- **Cap:** 10 co-contributor claims over the life of a project (`terms_requested_at` holds the place), so that changing the team again and again does not spend without end. Beyond it there is no claim and no deposit; the +1 still counts in the app.
- **Deposits:** a +1 makes one deposit per person it supports. The owner's stays a `project_vote` row; each co-contributor's is a `project_vote_contributor` row whose source is the `project_vote_contributors` id. These rows are reopened, never recreated: a redeem takes back everything an account holds on a claim, so one claim must keep one source. A team of 6 makes 6 calls, under the 10 of one operation, and session keys sign them.
- **Leaving:** unsigned deposits are cancelled. The claim and the signed deposits stay as history, and a voter who withdraws later redeems them too.
- **Checked on testnet (2026-12-25, read-only):** the co-contributor's claim id equals the MultiVault's `calculateTripleId`.

Rejected:

- `(project) hasTag (useful)`, as for resources: a project +1 vouches for the person's work, not for a document. `contributedTo` keeps the person as subject, so a reader goes from the person to their projects.
- `createdBy` (`enshrined`): says "sole creator", which co-contributors would contradict.
- `(voter) endorse (project)`: one triple per voter, and the claim no longer links the project to its owner.

### 3. Signing flow (API prepares, browser signs, API submits)

1. The member acts (+1, vote, validation). The API writes the Postgres row and an outbox event in one transaction, as today. The app count updates.
2. The API builds the user operation: call to the MultiVault (`deposit` or `redeem`), paymaster data, gas limits. It returns the operation hash.
3. The browser signs the operation hash with the member's **device session key** (section 3a), with no prompt. Without a valid session key, it asks for a **WebAuthn assertion** with the passkey instead (biometric prompt).
4. The BFF sends the signature to the API, which encodes it for the account and sends the operation to the bundler.
5. The outbox poller watches the receipt and writes `user_op_hash`, `tx_hash` and `published_at` on the row.

The web app holds no chain code beyond the WebAuthn call. The bundler and paymaster keys stay in the API.

If the member cancels a prompt, the row stays with "not signed yet": it counts in the app (Postgres is the source of truth), shows no proof, and offers "Confirm my validations" later (#232; "Sign on Intuition" until then). Pending rows are signed together in one batched operation, behind one prompt.

### 3a. Device session keys: one prompt per device, not per vote (decided 2026-11-29)

A biometric prompt for every +1 is too much friction. Instead:

- **One passkey prompt per device and per period** (30 days) enables a **session key** on the member's account. The key is generated **in the browser** and stays there (IndexedDB). The API never sees the private key; All-Aboard still cannot sign for the member.
- The key is a **permission** of the Kernel account, limited **on-chain** by policies the account enforces itself:

  | Policy | Rule |
  | --- | --- |
  | Call policy | Only the MultiVault, only `deposit` and `redeem`, **receiver = the member's own account**, value at most the fixed deposit |
  | Timestamp policy | Expires after 30 days |
  | Rate limit policy | A maximum number of operations over the key's life (quota per device) |

- **Without a prompt** (session key): skill +1s, resource votes, and withdrawing them.
- **With a prompt** (passkey): mission validations by a mentor, enabling or revoking a session key, adding a passkey to the account.
- **Expired or missing key** (new device, cleared storage): the vote counts in Postgres as "not signed yet". The next prompt enables a new key and signs the pending rows in the same batched operation.
- **Revocation**: a key expires on its own. Logging out deletes it from the browser; removing a device uninstalls the permission (passkey prompt).
- **What the proof means**: "signed by a key this member authorized on this device", no longer "confirmed with a biometric for this exact vote". Enough for votes and +1s; mission validations keep the prompt.
- **Key type**: ECDSA (secp256k1), because ZeroDev's ECDSA signer and policy contracts are deployed on testnet and its WebAuthn (P-256) signer is not. Script in the page (XSS) could read and use this key, but only within the policies: MultiVault only, small amounts, own account, until expiry. Later option: a non-extractable WebCrypto P-256 key with the WebAuthn signer, once deployed.
- Measured in the spike: enabling the key costs about 1.1 million extra gas once, then each vote costs about 30,000 more gas than with the passkey (policy checks).
- *Implemented in #214 (2026-12-02).* The passkey approves the key before any operation exists: the EIP-712 `Enable` hash depends on the policies, the key address and `Kernel.currentNonce()`, not on the user operation, so it is signed once and stored. The key's first operation installs it (enable mode), batched with the pending rows; a key never used is removed without a transaction. Quota: `AA_SESSION_KEY_QUOTA` operations (default 100), each signing up to 10 rows. The encodings are pinned by golden tests against the spike's session-key operations read back from testnet.

### 4. Who pays

- **Gas:** a **verifying paymaster** deployed by All-Aboard (eth-infinitism sample or equivalent). The API signs sponsorship only for operations that match a Postgres row: target is the MultiVault, function is `deposit` or `redeem`, term id and amount match the row, the sender is the member's account. Anything else is refused, so the paymaster cannot be drained by arbitrary calls.
- **Deposit:** a paymaster does not pay the value sent with a call. The operator therefore **tops up each account** with a small TRUST balance, enough for a quota of attestations (for example 20), and refills it. The rate limits of each feature also cap the sponsoring.
- **Redeemed TRUST stays in the account** and funds the next attestation. It counts toward the quota. This answers open question 2 of resource-votes.md.
- Members never buy TRUST and cannot add their own (product decision). The account balance is not shown as money in the app.

### 5. Bundler

**Self-hosted bundler** (Pimlico's open-source Alto, or equivalent) on Dokploy, pointed at the Intuition RPC. No hosted bundler is known for chains 13579 and 1155, and the single sequencer with no public mempool makes a private bundler enough. Switch to a hosted service if one supports Intuition later.

### 6. Passkey requirements

- **Several passkeys per member** (phone, laptop): drop the unique index on `webauthn_credentials.user_id`. Each new passkey is added to the account by an operation signed with an existing one (with Kernel: a second validator or a weighted validator; not tested in the spike).
- **P-256 only for signing.** New registrations set `supportedAlgorithmIDs: [-7]` (ES256). A member whose only passkey is RS256 or EdDSA, or a Google-only member, is asked to create a P-256 passkey before their first attestation.
- **Lost passkeys:** with no All-Aboard owner, losing every passkey loses the account. The stakes are small (sponsored balance only). The member creates a new passkey and a new account; the operator links the new address to the profile; past attestations stay on-chain under the old address, and the profile keeps showing them from Postgres. No social recovery in this ADR.

### 7. Rollout and migration

1. **Resource votes** are the first feature on member accounts: they have no on-chain history to migrate.
2. **New skill +1s and mission validations** switch next: the operator still creates the terms, the attester's account deposits.
3. **Co-signing past +1s:** a member can sign all the +1s they gave under the operator model in one batched operation ("Sign my past validations"). All-Aboard pays. The proof page then shows both: recorded by All-Aboard, signed by the member.
4. Members who never create an account keep operator-recorded attestations, shown as such on the proof page.

### 8. Code placement

- **`packages/blockchain`**: counterfactual address computation, user operation encoding helpers, WebAuthn signature encoding for the validator, golden tests. No secrets, no network.
- **`apps/api/src/intuition/`**: account service (address, deployment, top-ups), user operation builder, paymaster signer, bundler client, receipt tracking in the outbox poller.
- **`apps/web`**: a "sign" step that calls WebAuthn with a challenge from the API and posts the assertion to the BFF. No viem, no bundler, no keys.
- **Postgres**: `member_accounts` (`user_id`, `address`, `deployed_at`, `factory_version`), per-environment; attestation rows gain `user_op_hash`, `signed_at`, `signer_address`. *Implemented in #213 (2026-12-02) as two tables rather than columns on each product table: `member_attestations` (one deposit or redeem to sign per product row, with its status) and `member_user_operations` (`user_op_hash`, `signed_at`, `signer_address`, `tx_hash`, `published_at`). One product row can need a deposit then a redeem, and one operation batches rows of several features.*

### 9. Spike before acceptance

On testnet, with a throwaway passkey:

1. ~~Deploy the Coinbase Smart Wallet factory on chain 13579~~. Replaced: Kernel v3.3 is already there. **Done (2026-12-01): mainnet path.** All eight testnet contracts (Kernel implementation and factory, meta factory, passkey validator, ECDSA signer, call, timestamp and rate limit policies) were deployed through the Arachnid deterministic deployer, which is on mainnet. Replaying each deployment transaction as an `eth_call` on chain 1155 returns the same address; the factory needs the implementation first. Permissionless: the operator can send them. About 11.4 million gas in total, 0.00011 TRUST at the mainnet gas price of the day. EntryPoint v0.7 is already on mainnet. The meta factory is not needed: the SDK deploys accounts through the factory directly. Details in the [spike](../tasks/205-member-accounts-spike/README.md#mainnet-path-2026-12-01).
2. Done (2026-11-26): an account owned by a passkey (simulated in Node, WebAuthn assertion format), counterfactual address equal to the deployed one.
3. Done: eth-infinitism `VerifyingPaymaster` (0.7.0) deployed; Alto runs against the testnet RPC with `--chain-type arbitrum`.
4. Done: sponsored `deposit` then `redeem` on an existing triple. Minimum deposit 0.001 tTRUST; about 1% fee on entry and 1% on exit.
5. Done: the hosted indexer shows deposits and redemptions with the account as sender and receiver.
6. **Partly done (2026-11-29):** a real Windows Hello passkey in a Chromium browser signed a sponsored vote and withdrawal through the flow of section 3. **Done (2026-11-30):** an Android phone (Samsung Internet) with a synced passkey (BE and BS flags set), same gas. **Done (reported 2026-12-17):** Safari and iCloud Keychain on a real iPhone, on dev ([#232 checklist](../tasks/232-signing-ux/README.md#iphone-checklist-manual-dev)): sign-in, key approval, signing with no prompt, device removal, Safari reopened, private tab. Still to test: adding a passkey from a Google-only account, once Google sign-in is configured. Watch point: Safari only shows the passkey prompt from a user gesture, so the app should build the user operation before the click (or keep the server round trip short) rather than after it.
7. **Done (2026-12-01):** `linkedAccount`, object = checksummed address atom (section 2a).

8. Done (2026-11-29): a session key enabled by one passkey prompt signed four operations without prompt; the account refused out-of-policy calls.

Exit criterion: a passkey-signed, paymaster-sponsored deposit visible in the explorer and the indexer, with a cost per attestation known. **Met** on testnet:

| Operation (testnet, 0.1 gwei) | Gas | Cost |
| --- | --- | --- |
| First attestation (deploys the account) | 622,846 | 0.000063 tTRUST |
| Attestation (deposit) | 395,871 | 0.000040 tTRUST |
| Withdrawal (redeem) | 368,039 | 0.000037 tTRUST |

## Consequences

- **Positive:**
  - Attestations are signed by the members who give them. Other apps can weigh them by signer.
  - The CV survives All-Aboard: the claims and their signers stay on-chain.
  - A leaked operator key can no longer forge an attestation, only create empty terms.
  - Votes and +1s need no prompt once a device is enabled (section 3a); mission validations keep an explicit biometric act.
- **Negative:**
  - New infrastructure to run: factory, paymaster, bundler, account top-ups. Two hot keys in the API (operator, paymaster signer).
  - One biometric prompt per device every 30 days, plus one per mission validation.
  - A session key lives in the browser: XSS can use it within its policies until it expires.
  - Safari deletes storage written by scripts after 7 days without a visit, and some private windows refuse IndexedDB. The key is then lost: the next visit approves a new one, with one prompt (#232).
  - Members without a P-256 passkey get an extra step before their first attestation.
  - Costs grow with usage and are paid by All-Aboard ([monetization-ideas.md](../vision/monetization-ideas.md)).
  - The proof page has two cases to explain (operator-recorded, member-signed).
- **Risks:**
  - **Self-deployed contracts:** deploy the audited Kernel, validator and paymaster bytecode unchanged; any change needs a review.
  - **Vendor SDK:** the account depends on ZeroDev's SDK and contracts. They are open source and need no ZeroDev service (own bundler and paymaster).
  - **Paymaster drain:** strict sponsorship rules (section 4) and a balance alert like the operator's.
  - **Sybil accounts:** creating accounts is free for members, so eligibility rules and rate limits stay the real defence.
  - **Mainnet:** same as ADR 0009, a separate decision (security review, funding policy).
- **Env (with the implementation):** `INTUITION_BUNDLER_URL`, `INTUITION_PAYMASTER_ADDRESS`, `INTUITION_PAYMASTER_SIGNER_PRIVATE_KEY`, `INTUITION_ACCOUNT_FACTORY_ADDRESS`, account top-up amount and quota. Update [environment-variables.md](../deployment/environment-variables.md).

## Alternatives not chosen

| Alternative | Why not |
| --- | --- |
| Keep the operator as the only signer | The proof stays "All-Aboard says", which does not meet the product goal at scale (Context) |
| Members pay deposits and gas | Stops most students before their first vote, biases votes toward crypto holders, crypto promotion rules (MiCA, AMF), schools will not ask students to buy crypto |
| Coinbase Smart Wallet | Needs EntryPoint v0.6, absent on Intuition; factory not deployed (spike, 2026-11-26) |
| Embedded wallet provider (Privy, Dynamic, Web3Auth) | A third party holds or shards the key and becomes a dependency for every attestation. Kept as the fallback if the spike fails |
| Browser wallet (MetaMask, Rabby) | Excludes most of the audience |
| EIP-7702 on an EOA | Needs a secp256k1 private key held somewhere, which passkeys do not give |
| All-Aboard as a recovery owner | All-Aboard could then sign for the member |
| Intuition atom wallets | They belong to atoms, not to members |
| Operator deposits with the member's account as `receiver` | Shares land in the member's account, but the member signs nothing |

## Links

- Product: [resource-votes.md](../product/resource-votes.md), [certifications.md](../product/certifications.md), [missions.md](../product/missions.md), [monetization-ideas.md](../vision/monetization-ideas.md)
- Previous decisions: [ADR 0009](0009-certifications-intuition.md), [ADR 0010](0010-experience-certifications-missions.md), [ADR 0006](0006-authentication-passkeys.md), [ADR 0007](0007-oauth-google-sso.md)
- Sources: [Immunefi — Intuition scope](https://immunefi.com/bug-bounty/intuition/scope/), [RIP-7212](https://github.com/ethereum/RIPs/blob/master/RIPS/rip-7212.md), [ZeroDev — passkeys](https://docs.zerodev.app/sdk/advanced/passkeys), [viem — toWebAuthnAccount](https://viem.sh/account-abstraction/accounts/webauthn/toWebAuthnAccount)
