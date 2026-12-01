# Issue #205 — Spike: member smart accounts on Intuition testnet

**Issue:** https://github.com/AllAboard-THP/All-Aboard/issues/205

## Goal

Check the assumptions of [ADR 0011](../../adr/0011-member-smart-accounts.md) (section 9) on the Intuition testnet, with a throwaway passkey, before the ADR moves to Accepted: a member signs a deposit with their passkey, and All-Aboard pays.

## Status (2026-12-01)

**Spike closed: ADR 0011 accepted on 2026-12-01.** Safari and iCloud Keychain are deferred to the beta.

**On-chain part done; exit criterion met.** A member account owned by a P-256 passkey (simulated in Node, real WebAuthn assertion format) sent a paymaster-sponsored `deposit` and `redeem` on testnet. Both show in the explorer and the hosted indexer under the account address.

**Browser test done on 2026-11-29** with a real Windows Hello passkey in Opera (Chromium): the vote and the withdrawal were signed in the browser and succeeded on-chain. See [Browser test](#browser-test-2026-11-29).

**Phone test done on 2026-11-30** with Samsung Internet on Android and a synced passkey (backup flags set): same result, same gas. See [Phone test](#phone-test-2026-11-30).

**Profile link and mainnet path settled on 2026-12-01:** `(person) linkedAccount (checksummed address atom)`, and every account contract can be replayed on mainnet at the same address. See [Profile link predicate](#profile-link-predicate-2026-12-01) and [Mainnet path](#mainnet-path-2026-12-01). Nothing on-chain remains open; Safari is deferred to the beta.

**Main finding:** the account implementation changes. Coinbase Smart Wallet needs EntryPoint v0.6, which is absent on Intuition. **ZeroDev Kernel v3.3 with the passkey validator 0.0.3 (EntryPoint v0.7) is already deployed on testnet** and works. See [Results](#results-2026-11-26).

## Files in this folder

| File | Role |
|------|------|
| `README.md` | This index and the results |

The spike scripts and throwaway keys stayed outside the repo (session scratch). The passkey simulation is described in [Setup used](#setup-used).

## Setup

| Item | Value |
| --- | --- |
| Chain | Intuition Testnet, id `13579`, token `tTRUST`, RPC `https://testnet.rpc.intuition.systems/http` |
| MultiVault | `0x2Ece8D4dEdcB9918A398528f3fa4688b1d2CAB91` (the one the hosted indexer tracks, [ADR 0009](../../adr/0009-certifications-intuition.md) §1) |
| EntryPoint | v0.7 `0x0000000071727De22E5E9d8BAf0edAc6f37da032`, v0.8 `0x4337084D9E255Ff0702461CF8895CE9E3b5Ff108` |
| GraphQL | `https://testnet.intuition.sh/v1/graphql` |

## Preliminary checks (2026-11-26)

Read-only calls with `viem` and the chains from `@0xintuition/deployments`. No transaction sent.

| Check | Testnet (13579) | Mainnet (1155) | How |
| --- | --- | --- | --- |
| RIP-7212 P-256 precompile at `0x100` | Returns `1` for a valid signature | Same | `eth_call` with a fresh P-256 key pair and a signature from Node `crypto` (`hash ‖ r ‖ s ‖ x ‖ y`) |
| EntryPoint v0.6 `0x5FF137D4…2789` | Absent | Absent | `eth_getCode` |
| EntryPoint v0.7 | Deployed | Deployed | `eth_getCode` |
| EntryPoint v0.8 | Deployed | Deployed | `eth_getCode` |
| Coinbase Smart Wallet factory v1.1 `0xBA5ED110…5842` | Absent | Absent | `eth_getCode` |
| Safe singleton factory `0x914d7Fec…43d7` | Absent | Deployed | `eth_getCode` |
| Daimo `P256Verifier` `0xc2b78104…4De4` | Deployed | Absent | `eth_getCode` |

Not checked yet: an invalid signature returning empty output at `0x100`, and whether any hosted bundler or paymaster supports chain 13579 or 1155.

Additional reads (2026-11-26):

| Contract | Testnet (13579) | Mainnet (1155) |
| --- | --- | --- |
| Coinbase Smart Wallet factory v1 `0x0BA5ED0c6AA8c49038F819E587E2633c4A9F428a` | Absent | Absent |
| ZeroDev Kernel v3.3 implementation `0xd6CEDDe84be40893d153Be9d467CD6aD37875b28` | Deployed | Absent |
| ZeroDev Kernel v3.3 factory `0x2577507b78c2008Ff367261CB6285d44ba5eF2E9` | Deployed | Absent |
| ZeroDev meta factory `0xd703aaE79538628d27099B8c4f621bE4CCd142d5` | Deployed | Absent |
| ZeroDev passkey (WebAuthn) validator 0.0.3 `0x7ab16Ff354AcB328452F1D445b3Ddee9a91e9e69` | Deployed | Absent |
| Arachnid deterministic deployer `0x4e59b44847b379578588920cA78FbF26c0B4956C` | Deployed | Deployed |
| CreateX `0xba5Ed099633D3B313e4D5F7bdc1305d3c28ba5Ed` | Deployed | Deployed |

Coinbase Smart Wallet also targets EntryPoint v0.6 only, which is absent on both chains.

## Results (2026-11-26)

### Setup used

| Piece | Value |
| --- | --- |
| Account | ZeroDev Kernel v3.3, sudo validator = passkey validator 0.0.3, EntryPoint v0.7 (`@zerodev/sdk` 5.5, `@zerodev/passkey-validator` 5.6, `viem` 2.58) |
| Passkey | P-256 key generated in Node `crypto`. Signatures built exactly like a browser assertion: `authenticatorData` (rpIdHash, flags UP+UV), `clientDataJSON` with the user operation hash as base64url challenge, low-s `r`/`s` |
| RIP-7212 | Custom `signMessageCallback` that sets `usePrecompiled = true` and exposes `usePrecompiled(chainId)`. The SDK's built-in list does not include chain 13579 |
| Paymaster | eth-infinitism `VerifyingPaymaster` from `@account-abstraction/contracts` 0.7.0, unchanged, deployed at `0x933b93eb9eae81dea4330195e5b007a786bc34fc` ([tx](https://testnet.explorer.intuition.systems/tx/0x0320aca9c9a7d85c540831c3bc481f151f93f7c2d01f9c97ca55726ab1503e9b), 1,208,584 gas). Verifying signer = a throwaway spike wallet; EntryPoint deposit 0.5 tTRUST |
| Bundler | Pimlico Alto in Docker (`ghcr.io/pimlicolabs/alto`, image of 2026-08-18): `--entrypoints <v0.7> --rpc-url <testnet RPC> --chain-type arbitrum --safe-mode false --deploy-simulations-contract true`, one throwaway executor key funded with 0.5 tTRUST. Worked on first start |
| Term | An existing triple on the indexed MultiVault, `0x7fa7125e…d8b3`, curve `1` (default) |
| Account | `0x3824dF106BF8364a074153869A1B0413625BF074`, counterfactual address computed before deployment, deployed by the first user operation |

The operator pre-funded the account with 0.03 tTRUST for the deposit value; the paymaster paid all gas.

### Measurements

Gas price on testnet: 0.1 gwei.

| Operation | Gas used | Cost (tTRUST) | Latency (send → receipt) | Tx |
| --- | --- | --- | --- | --- |
| Deposit 0.01, first operation (deploys the account) | 622,846 | 0.0000627 | 4.3 s | [0x1c4d…12a0](https://testnet.explorer.intuition.systems/tx/0x1c4d4cb56cdcc03ad65dfcece7520ea8fcff6b8629e4ed25cb9d4766651512a0) |
| Redeem all shares | 385,212 | 0.0000388 | 2.9 s | [0x9e7e…f1f4](https://testnet.explorer.intuition.systems/tx/0x9e7ef9d65b199669acaa5ee752b4d3647488c69c228158a67da8bf8b3aa1f1f4) |
| Deposit 0.01, account already deployed | 395,871 | 0.0000398 | 3.5 s | [0xfec5…fe96](https://testnet.explorer.intuition.systems/tx/0xfec5a49fa1196e29a6e0a5021799965a0e081fcb313c6744d8e528b46ea9fe96) |
| Redeem, account already deployed | 368,039 | 0.0000370 | 3.1 s | [0xfc0f…024f](https://testnet.explorer.intuition.systems/tx/0xfc0f1364bcdf6bddd78d5d1a98c7ee37db5c614131b17aa304d3cb172faa024f) |
| Deposit, signature checked in Solidity (`usePrecompiled = false`) | 726,221 | 0.0000731 | 3.3 s | [0x2522…6526](https://testnet.explorer.intuition.systems/tx/0x2522e29611b53fcc0ca721b88efe361908fc4abd789f60fca3b050532ca06526) |
| Redeem, Solidity check | 701,885 | 0.0000706 | 3.2 s | [0x4eb2…31c9](https://testnet.explorer.intuition.systems/tx/0x4eb2e2bd345f1a08ed556a352da65129d0300c5459f77910dce4925d345bbc31) |

MultiVault economics (from `getGeneralConfig` and the runs):

- **Minimum deposit: 0.001 tTRUST** (`minDeposit`). Atom cost and triple cost are both about 0.001 tTRUST.
- A 0.01 deposit gave shares worth 0.0099 (about 1% entry fee); redeeming returned 0.009801 (about 1% exit fee). **A deposit then withdrawal loses about 2%.**

### What this means

- **Cost per attestation: about 0.00004 tTRUST of gas** once the account exists, plus the deposit itself, which stays in the vault (minus fees) and comes back on withdrawal. The first attestation of a member costs about 1.6x because it deploys the account. Mainnet prices are not measured.
- **The precompile saves about 330,000 gas per operation (about 45%).** The SDK must be told to use it on Intuition (custom callback above); otherwise it silently falls back to the Solidity verifier.
- **The indexer attributes the positions to the member.** `deposits` and `redemptions` in `testnet.intuition.sh` show the smart account as `sender_id` and `receiver_id`, not the bundler. Positions return to `0` shares after redeem.
- **A self-hosted Alto is enough**: no change needed for an Orbit chain beyond `--chain-type arbitrum`.

### Browser test (2026-11-29)

A local test page and a small Node server reproduce the flow of [ADR 0011](../../adr/0011-member-smart-accounts.md) §3: the server builds the Kernel user operation (with paymaster data), the browser signs its hash with `navigator.credentials.get`, the server encodes the assertion for the validator and sends the operation to Alto.

| Item | Value |
| --- | --- |
| Origin, RP id | `http://localhost:8787`, `localhost` |
| Registration | `navigator.credentials.create`, `pubKeyCredParams: [{ alg: -7 }]`, platform authenticator, resident key, user verification required. Public key read with `getPublicKey()` (SPKI) |
| Assertion | `allowCredentials` = the credential, challenge = user operation hash, `userVerification: "required"`. The DER signature is converted to low-s `r`, `s` on the server (`parseAndNormalizeSig`) |
| Paymaster, bundler | Redeployed after the first spike's throwaway keys were lost: `VerifyingPaymaster` `0xdb9af07546a2428c341076be222183b1eb50ea5d`, same Alto setup |

| Browser, authenticator | Operation | Result | Gas | Flags | Send → receipt, prompt included | Tx |
| --- | --- | --- | --- | --- | --- | --- |
| Opera 140 (Chromium 157) on Windows, Windows Hello | Deposit 0.01, deploys the account | Success | 622,760 | `0x05` (UP, UV) | 12.6 s | [0x463c…0a38](https://testnet.explorer.intuition.systems/tx/0x463c68e9dd1e2e7277d5d39fb6706ff29949b73842648fe76450c49c9c4d0a38) |
| Same | Redeem | Success | 367,714 | `0x05` | 10.6 s | [0x5e2c…cb07](https://testnet.explorer.intuition.systems/tx/0x5e2cb85667ab7750f9fb41ad0bdbcc53235b5d8231bf36d78b9e64d3a3eecb07) |

Findings:

- A real browser assertion verifies on-chain through the RIP-7212 precompile with no change to the validator: same gas as the simulated passkey.
- The browser returns `clientDataJSON` with `origin` and `crossOrigin` and nothing else the validator rejects; the server only needs the position of `"type":"webauthn.get"`.
- One biometric prompt per operation, as planned. Most of the 10 to 13 seconds is the user at the prompt; the chain part was 3 to 4 seconds in the first run.
- The account address is known right after registration (counterfactual) and the first vote deploys it.

### Phone test (2026-11-30)

The same page and server, opened on an Android phone. WebAuthn needs a secure origin, so the local server was reached through a temporary Cloudflare quick tunnel (HTTPS); the RP id was the tunnel's hostname. The tunnel was stopped after the test.

| Browser, authenticator | Operation | Result | Gas | Flags | Send → receipt, prompt included | Tx |
| --- | --- | --- | --- | --- | --- | --- |
| Samsung Internet 31 (Chromium 148) on Android 10, phone screen lock | Deposit 0.01, deploys a new account | Success | 623,201 | `0x1d` (UP, UV, BE, BS) | 8.4 s | [0x19be…544f](https://testnet.explorer.intuition.systems/tx/0x19bee4047bc47b772bf5d08042ea15f690dbc640e1c3c697ba947aab887f544f) |
| Same | Redeem | Success | 368,466 | `0x1d` | 6.2 s | [0x0689…efda1](https://testnet.explorer.intuition.systems/tx/0x0689cbbff86d1eb74c49d2bad801a53b741cf8a35cf39092e5aa8af9d88efda1) |

Findings:

- The phone's passkey has the backup-eligible (BE) and backed-up (BS) flags: it is a **synced passkey** held by the phone's password manager (Google Password Manager or Samsung Pass; the page does not tell which). The validator accepts it with no change; the flags are not checked on-chain.
- Gas matches the desktop test within 0.1%, so the authenticator does not change the cost.
- A passkey is tied to its RP id: the Windows Hello passkey made on `localhost` cannot be used on another domain. In production the RP id is the All-Aboard domain, so it stays stable. A passkey synced to a new device signs for the same account; a passkey created on a new device is a new owner and needs the "add a passkey" flow (not tested).

### Session keys (2026-11-29)

Goal: no biometric prompt per vote (decision in [ADR 0011](../../adr/0011-member-smart-accounts.md) §3a). One passkey prompt enables a session key on the account; the key then signs alone, within on-chain policies.

ZeroDev permission contracts, read on 2026-11-29:

| Contract | Testnet | Mainnet |
| --- | --- | --- |
| ECDSA signer `0x6A6F069E2a08c2468e7724Ab3250CdBFBA14D4FF` | Deployed | Absent |
| Call policy 0.0.5 `0x85770b902D1e503D5f5141d9eaC16d0d08eEaDd2` | Deployed | Absent |
| Timestamp policy `0xB9f8f524bE6EcD8C945b1b87f9ae5C192FdCE20F` | Deployed | Absent |
| Rate limit policy `0xf63d4139B25c836334edD76641356c6b74C86873` | Deployed | Absent |
| Gas policy, sudo policy | Deployed | Absent |
| WebAuthn signer (0.0.1 to 0.0.4) | Absent | Absent |

Setup (`@zerodev/permissions` 5.6): account with the passkey as sudo validator and a permission validator as regular plugin. Session key: secp256k1 (`toECDSASigner`). Policies: call policy (MultiVault `deposit` with `receiver == account` and value ≤ 0.01; `redeem` with `receiver == account`), timestamp (30 days), rate limit (4 operations). Passkey simulated in Node, as in the first run.

| # | Operation | Expected | Result | Gas | Passkey prompts | Tx |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Deposit 0.01, first op: deploys the account and enables the session key | Accepted | Accepted | 1,531,957 | **1** | [0x3c4b…540b](https://testnet.explorer.intuition.systems/tx/0x3c4b75652278b1ace9cd5839f48a4ef80a7f06fa52c044180bed408598af540b) |
| 2 | Redeem, session key | Accepted | Accepted | 398,815 | 0 | [0xff51…e210](https://testnet.explorer.intuition.systems/tx/0xff51c7fc368262111ceccf5799e7e05eb1f09df487e107b354a8e2c77e69e210) |
| 3 | Deposit 0.01, session key | Accepted | Accepted | 426,366 | 0 | [0x716d…31e3](https://testnet.explorer.intuition.systems/tx/0x716de39d000f53960397bdc3b0561c1e61325ffe910c5867312213c7b19e31e3) |
| 4 | Redeem, session key | Accepted | Accepted | 398,815 | 0 | [0x8784…1795](https://testnet.explorer.intuition.systems/tx/0x878408057f7ad925abedd0d5b8da8b648e2e334ccb738dcb4643e0e002f61795) |
| x | Send 0.01 TRUST to another address | Refused | Refused at validation (`AA23`, call policy) | – | 0 | – |
| x | Deposit 0.02 (above the value limit) | Refused | Refused (`AA23`) | – | 0 | – |
| x | Deposit with another receiver | Refused | Refused (`AA23`) | – | 0 | – |
| x | Redeem to another receiver | Refused | Refused (`AA23`) | – | 0 | – |
| x | 5th operation (rate limit of 4) | Refused | Refused (`AA23`, rate limit) | – | 0 | – |

Findings:

- **One prompt, then none**: operations 2 to 4 were signed by the session key alone. Refused operations fail at simulation, so they cost nothing and never reach the chain.
- **Cost**: enabling the key adds about 1.1 million gas once per device (compare 623k for a first passkey deposit). Each vote then costs about 426k gas instead of 396k (+8%, the policy checks).
- **Receiver check matters**: without `receiver == account`, a stolen key could redeem the member's positions to another address. The policy blocks it.
- The rate limit policy deployed on testnet counts operations over the key's life (no reset). A per-day limit stays in Postgres, as for skill +1s.

**Bundler incident**: during the first run, Alto accepted user operations, took them out of its mempool and never sent the bundle, with no error in the logs; the client waited until its timeout. A restart of the container fixed it and the full run then took about 4 seconds per operation. Production needs a health check that restarts Alto when accepted operations stay unbundled (for example, no receipt after 60 seconds).

### Profile link predicate (2026-12-01)

Decision in [ADR 0011](../../adr/0011-member-smart-accounts.md) §2a: `(person atom) linkedAccount (account atom)`. Checks behind it:

| Check | Result |
| --- | --- |
| `linkedAccount` in `@0xintuition/predicates` 0.1.0-alpha.1 | `enshrined`, launch set, id `0xd8a32acc6237ab21be285953b01508c7a22f523bf122aa3ab044b21d266c2c6c`, "Connects the subject identity to one of its platform account atoms" |
| Predicate atom on-chain (`isTermCreated`) | Testnet: yes. Mainnet: no, the publisher creates it once |
| `linkedAccount` triples already on the indexer | None on testnet or mainnet |
| How the hosted indexer stores accounts | Atoms whose data is the checksummed address string are typed `Account` and joined to `accounts.atom_id` (e.g. `0xFf6fEACA…d839` → atom `0x000a3943…fbef`) |
| Atom id of an address | `MultiVault.calculateAtomId(utf8("0xFf6fEACA…d839"))` = `0x000a3943…fbef`, the indexer's id. The lowercase string gives `0x84f64770…427d`. `@0xintuition/ids` `calculateAtomId("0xFf6f…")` treats the string as raw bytes and gives `0xdf0d7559…e789`: wrong for this use |
| `buildEthereumAccount` (`@0xintuition/primitives`) | JSON-LD `EthereumAccount` atom, another id; not typed `Account` by the indexer. Rejected |

### Mainnet path (2026-12-01)

For each contract, the testnet deployment block was found by bisecting `eth_getCode`; every deployment was a transaction from `0x91e56c9d…a00d` to the Arachnid deployer `0x4e59b448…956C`. The same calldata was then sent as an `eth_call` (and `eth_estimateGas`) to Arachnid on mainnet (chain 1155). Read-only, nothing was sent.

| Contract | Mainnet now | Replay result | Gas |
| --- | --- | --- | --- |
| Kernel v3.3 implementation `0xd6CEDDe8…5b28` | Absent | Same address | 5,590,090 |
| Kernel v3.3 factory `0x2577507b…F2E9` | Absent | Reverts alone; same address once the implementation exists (state override) | 275,421 |
| Meta factory `0xd703aaE7…42d5` | Absent | Same address; not needed (see below) | 508,345 |
| Passkey validator 0.0.3 `0x7ab16Ff3…9e69` | Absent | Same address | 1,109,754 |
| ECDSA signer `0x6A6F069E…D4FF` | Absent | Same address | 421,933 |
| Call policy 0.0.5 `0x85770b90…EaDd2` | Absent | Same address | 2,636,859 |
| Timestamp policy `0xB9f8f524…E20F` | Absent | Same address | 383,897 |
| Rate limit policy `0xf63d4139…6873` | Absent | Same address | 450,897 |
| EntryPoint v0.7 | **Present** | — | — |

- Total about 11.4 million gas: **0.00011 TRUST** at the mainnet gas price of 2026-12-01 (0.01 gwei).
- Order: the implementation before the factory. Anyone can send these transactions, so the operator wallet does it; no help from ZeroDev or Intuition needed. The SDK's default addresses then work on mainnet unchanged.
- The meta factory's owner is ZeroDev (`0x97751373…aE8A`) and our factory is not approved on it, even on testnet. The test accounts were deployed by the factory directly (`initCode` of the browser-test operation starts with `0x2577507b…`), so the meta factory can be skipped.
- Still needed on mainnet, deployed by us: the `VerifyingPaymaster`, Alto's simulation contract (`--deploy-simulations-contract`), the `linkedAccount` predicate atom.

### Not tested

- **Safari and iCloud Keychain (iPhone, Mac): deferred to the beta (decided 2026-11-30)**, as no Apple device was available. Low risk on the signature side: Safari uses the same WebAuthn API and ES256 keys, and an iCloud passkey is a synced passkey like the Android one, which the validator accepted. Risk to check before opening the beta to Apple users: Safari requires the `navigator.credentials.get` call to come from a user gesture (transient activation). The test page fetches the operation from the server after the click and only then asks for the passkey, which Safari may refuse (`NotAllowedError`). The app should prepare the operation before the click, or keep the round trip short, and test it on a real iPhone.
- A forged passkey signature and a user operation without a paymaster signature being rejected. Expected from the contracts, not run.
- Adding a second passkey to an account (Kernel: install another validator, or ZeroDev's weighted validator).
- The paymaster policy (only MultiVault `deposit`/`redeem` matching a Postgres row): the spike signed every operation.
- Session key in a real browser (IndexedDB storage, expiry, revocation by uninstalling the permission).
- Actually sending the mainnet deployments: simulated only (see [Mainnet path](#mainnet-path-2026-12-01)).

## Checklist (from the issue)

- [x] ~~Deploy the Coinbase Smart Wallet factory~~ → replaced: Kernel v3.3 and the passkey validator are already on 13579. Mainnet path checked on 2026-12-01: replayable at the same addresses
- [x] Create an account owned by a passkey; the counterfactual address is the one deployed (simulated passkey; browser in the WebAuthn item below)
- [x] Deploy a verifying paymaster and run a bundler (Alto) against the testnet RPC
- [x] Send a sponsored `deposit` on an existing triple, signed by the passkey, then a `redeem`; measure gas and the minimum deposit
- [x] Check that the hosted indexer shows the deposit under the account address
- [ ] Test the WebAuthn prompt in Chrome, Safari and on a phone, with a synced passkey (iCloud, Google). **Mostly done:** Chromium (Opera) on Windows with Windows Hello (2026-11-29), Samsung Internet on Android with a synced passkey (2026-11-30). Safari and iCloud Keychain deferred to the beta (see [Not tested](#not-tested))
- [x] Session keys: one prompt per device, on-chain policies enforced (added 2026-11-29, ADR 0011 §3a)
- [x] Choose the predicate for the profile-to-account link in `@0xintuition/predicates`: `linkedAccount` (2026-12-01)

**Exit criterion:** a passkey-signed, paymaster-sponsored deposit visible in the explorer and the indexer, with a known cost per attestation.

## Out of scope

No product code, no migration, no mainnet.

## Links

- [ADR 0011](../../adr/0011-member-smart-accounts.md), [ADR 0009](../../adr/0009-certifications-intuition.md), [spike #161](../161-certifications-spike/README.md)
- Product: [resource-votes.md](../../product/resource-votes.md)
- [Documentation index](../../INDEX.md)
