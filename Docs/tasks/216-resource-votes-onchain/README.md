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
| 1 — Terms | Resource atom, `useful` tag, `hasTag` claim and `authoredBy` triple in `packages/blockchain`; operator publisher; `/r/<id>` alias | This PR |
| 2 — Member votes | Deposit / redeem rows for each vote, switch and withdrawal; session-key signing; signing prompt and proof links on the resource page | Next |

## PR 1 — Terms

- **`packages/blockchain`**: `resourceAtom`, `USEFUL_TAG`, `resourceTerms` (`claim`, `againstId`, `authorship`), predicates `hasTag` and `authoredBy` checked against the registry. Golden tests pin every id; they equal the MultiVault's own `calculateAtomId`, `calculateTripleId` and `getCounterIdFromTripleId` on testnet (2026-12-18).
- **Migration `0024_resource_terms`**: on `resources`, `claim_triple_id`, `authorship_triple_id`, `terms_tx_hash`, `terms_published_at`, and the retry state of the certification publisher (`publish_attempts`, `publish_error`, `next_publish_at`).
- **Outbox event `resource.published`**, one per resource, queued when a resource becomes `published` (mentor approval; created by a mentor or admin) and on the first vote of a resource published before. The consumer (`resource-publisher.ts`) creates what is missing, with the backoff of ADR 0009 §5, and skips a resource that is no longer published.
- **Web**: `/r/<resource uuid>` redirects (308) to the resource page.

## Testnet checks (2026-12-18, read-only)

- A member holding shares in a +1's claim cannot deposit in its counter vault (`MultiVault_HasCounterStake`); an account without shares can.
- `Kernel.execute([redeem(claim), deposit(counter)])` from the account passes; `[deposit(counter), redeem(claim)]` reverts. The redeem returns about 0.00978 tTRUST, less than the 0.01 deposit: the account's sponsored balance covers the difference.
- The operator had 0.064 tTRUST, less than one triple (0.1). It needs funds before terms or +1s can be published on dev.

## Acceptance

- [ ] Vote, switch and withdrawal visible on the testnet indexer under the member's account (PR 2)
- [ ] `pnpm verify` OK
