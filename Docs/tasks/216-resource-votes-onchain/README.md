# Issue #216: Resource votes on-chain, from member accounts

**Issue:** https://github.com/AllAboard-THP/All-Aboard/issues/216

## Goal

Members' resource votes become deposits from their own account on Intuition testnet: a +1 in the vault of `(resource) hasTag (useful)`, a -1 in its counter vault. Switching is a redeem then a deposit in one operation; withdrawing is a redeem ([resource-votes.md](../../product/resource-votes.md), [ADR 0011](../../adr/0011-member-smart-accounts.md) §2b).

## Files in this folder

| File | Role |
|------|------|
| `README.md` | This note: delivery, terms, checks |

## Delivery

| PR | Scope | State |
|----|-------|-------|
| 1 — Terms | Resource atom, `useful` tag, `hasTag` claim and `authoredBy` triple in `packages/blockchain`; operator publisher; `/r/<id>` alias | Merged (#238) |
| 2 — Member votes | Deposit / redeem rows for each vote, switch and withdrawal; session-key signing; signing prompt and proof links on the resource page | This PR |

## PR 1 — Terms

- **`packages/blockchain`**: `resourceAtom`, `USEFUL_TAG`, `resourceTerms` (`claim`, `againstId`, `authorship`), predicates `hasTag` and `authoredBy` checked against the registry. Golden tests pin every id; they equal the MultiVault's own `calculateAtomId`, `calculateTripleId` and `getCounterIdFromTripleId` on testnet (2026-12-18).
- **Migration `0024_resource_terms`**: on `resources`, `claim_triple_id`, `authorship_triple_id`, `terms_tx_hash`, `terms_published_at`, and the retry state of the certification publisher (`publish_attempts`, `publish_error`, `next_publish_at`).
- **Outbox event `resource.published`**, one per resource, queued when a resource becomes `published` (mentor approval; created by a mentor or admin) and on the first vote of a resource published before. The consumer (`resource-publisher.ts`) creates what is missing, with the backoff of ADR 0009 §5, and skips a resource that is no longer published.
- **Web**: `/r/<resource uuid>` redirects (308) to the resource page.

## PR 2 — Member votes

- **One position per vote** (`reconcileMemberPosition`, `member-accounts/attestations.ts`). A vote row (`source_type = resource_vote`) holds at most one deposit: in the claim's vault for a +1, in its counter vault for a -1, none once withdrawn. On each change the API compares the target with what is queued: rows that already lead there are kept; otherwise unsigned rows are cancelled and the difference with what is signed is queued, a redeem then a deposit (distinct timestamps keep that order).
- **Order on-chain** (`selectRows`, `signing.ts`): the steps of one source are signed in order. A source with a step in flight (`submitted`), or a step skipped in this operation (term missing, balance short, shares not mined yet), waits for the next one. Without this, a switch could send the deposit against while the +1 is not mined, and the MultiVault would revert the whole operation, +1s included.
- **Previous account**: a position held by an account whose owner passkey was deleted cannot be redeemed. No redeem is queued for it; the new account deposits. Pending rows of a previous account are cancelled when the next operation is prepared (`error = previous account`). This also fixes withdrawing a +1 signed by an old account, which left the prompt waiting forever.
- **Session keys** sign votes too (`SESSION_KEY_SOURCES`): same MultiVault calls and cap, no new approval.
- **Votes given before**: when a resource's terms are published (or found already published), the deposits of its active votes are queued (`queueExistingVotes`).
- **Resource deleted**: unsigned steps of its votes are cancelled; signed positions stay on-chain as history.
- **API**: `GET /resources/:id/votes` returns `proof` (term ids, counter vault, tx) once the terms exist, and `viewer.vote.signature` (`pending`, `submitted`, `confirmed`, account, tx).
- **Web**: the vote panel shows the signing prompt to eligible voters, refreshes it after a vote or a withdrawal, links the voter's confirmed deposit and the resource's terms.
- **Tests**: the fake chain now refuses a deposit on one side while shares are held on the other, like the MultiVault. Database tests cover vote, switch in one operation, withdrawal, flips before signing, waiting for the redeem to land (fails without the guard), deletion, and the stale redeem of a previous account.

## Testnet checks (2026-12-18, read-only)

- A member holding shares in a +1's claim cannot deposit in its counter vault (`MultiVault_HasCounterStake`); an account without shares can.
- `Kernel.execute([redeem(claim), deposit(counter)])` from the account passes; `[deposit(counter), redeem(claim)]` reverts. The redeem returns about 0.00978 tTRUST, less than the 0.01 deposit: the account's sponsored balance covers the difference.
- The operator had 0.064 tTRUST, less than one triple (0.1). It needs funds before terms or +1s can be published on dev.

## Off by default (2026-12-18)

Without users or another app reading these votes, the on-chain part adds cost (about 0.3 tTRUST per resource for the operator, a deposit per vote) and no value yet. `INTUITION_RESOURCE_VOTES_ENABLED` gates the three entry points: queuing the terms (`enqueueResourceTerms`), queuing a voter's deposit (`syncVotePosition`) and the terms consumer in the publisher loop. Off, votes count in Postgres only; events queued before stay in the outbox. The ordering guard in `selectRows` stays on: it protects any source with several steps.

## Acceptance

- [ ] Vote, switch and withdrawal visible on the testnet indexer under the member's account (PR 2)
- [ ] `pnpm verify` OK
