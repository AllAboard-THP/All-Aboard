# Issue #232: Signing UX (wording, inline passkey, Safari)

**Issue:** https://github.com/AllAboard-THP/All-Aboard/issues/232

## Goal

Remove the frictions left after #213 and #214 ([ADR 0011](../../adr/0011-member-smart-accounts.md)). Members confirm their +1s and votes in words about what they do, not about the chain. Members with no P-256 passkey are not stuck. The flow works on iPhone.

## Files in this folder

| File | Role |
|------|------|
| `README.md` | This note: scope, wording, checks |

## 1. Wording

"Intuition" only appears where a proof is shown: proof links, proof disclosures, mission publication notes. Everywhere else, the member *confirms* their validations.

| Where | Before | After (fr / en) |
|-------|--------|-----------------|
| Signing button | Signer sur Intuition | Confirmer mes validations / Confirm my validations |
| Signing status | … pas encore signée sur Intuition | … pas encore confirmée / … not confirmed yet |
| Session-key devices list | Appareils qui signent sur Intuition | Appareils autorisés à confirmer / Devices allowed to confirm |
| Passkeys list | Passkeys | Passkeys de connexion / Sign-in passkeys |
| Account card | Compte Intuition | Compte de preuve / Proof account |

The two lists used to look alike: during the #214 testnet check, "Revoke" in the passkeys list was clicked instead of "Remove" in the devices list.

## 2. Inline passkey

When the member has no P-256 passkey (Google sign-in only, or another algorithm), the signing prompt shows "Add a passkey on this device" next to the message. The new passkey creates the member's account (ADR 0011 §6), then the prompt starts over and offers "Confirm my validation". No API change: `needs_passkey` only happens with no P-256 passkey at all, and registration only accepts P-256.

## 3. Safari / iPhone

- **User gesture.** Every passkey prompt of the signing flow opens before any `await` in the click handler: key approval, passkey signing, device removal, and now adding a passkey. For the last one, the registration options are fetched as soon as the button shows (`fetchPasskeyRegistrationOptions`, refreshed every 4 minutes; the API keeps a challenge 5 minutes), then `registerPasskeyWithOptions` runs in the click. A test checks the call happens in the click itself.
- **Key deleted by Safari.** Safari clears storage written by scripts after 7 days without a visit. The browser then has no key while the API still lists the old one: the prompt offers to approve a new key (one prompt), with no error. The old key stays in the devices list until it expires or is removed.
- **Private windows.** If IndexedDB refuses to save the approved key, approval still succeeds: the key signs while the page stays open, and the next visit approves a new one. Reading a key that cannot be read returns "no key".
- **Not changed yet.** The "Add a passkey" buttons on the profile (account card, passkeys list) still fetch their options after the click. If the iPhone check shows Safari blocking them, they get the same prefetch.

- **Finding the +1 (found during the iPhone check, 2026-12-17).** A reply had nothing to tap except its author's small name, which is the only way to the profile where +1s are given. The request author now sees "Give … a +1" under each reply from a registered member; it opens the +1 card of that profile. The reply count on post cards opens the request.

### iPhone checklist (manual, dev)

**Result (reported 2026-12-17):** steps 1–3 and 5–7 pass on a real iPhone. Step 4 is not tested: Google sign-in is not configured yet. Run it once it is.

1. Sign in with a passkey (iCloud Keychain).
2. On your own request, tap "Give … a +1" under a reply, give the +1, then "Confirm my validation": one prompt. On the explorer, the first operation is in enable mode (nonce key `0x01 02…`).
3. Two more +1s: confirmed with no prompt.
4. With an account that only signs in with Google: "Add a passkey on this device" from the prompt, then confirm.
5. Remove the device under "Devices allowed to confirm": one prompt.
6. Close Safari, reopen it, give a +1: no prompt.
7. Same in a private tab: the passkey flow works, with no error.

## 4. Proof disclosure on profiles

The +1 disclosure said All-Aboard records each +1 "on behalf of the person who gives them: they do not sign them themselves". With member signing on, that is wrong: the attester's own account deposits on the +1 (ADR 0011 §2).

- `GET /users/:id/certifications`: a published +1's `proof` gains `signedByAttester { account, txHash? }` when a confirmed deposit from the attester's account exists (`member_attestations`, `certification`, `deposit`).
- The profile picks one text: every published +1 signed by its attester, none, or a mix (`certificationDisclosure` in `lib/intuition-proof.ts`).
- Mission validations keep their text: they are still published by All-Aboard on the mentor's behalf (no member signing for them yet).

## Not in this issue

Mission validations keep one passkey prompt each (ADR 0011 §3a).
