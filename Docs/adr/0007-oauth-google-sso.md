# ADR 0007 — Google sign-in (OAuth 2.0)

## Status

Accepted — 2026-06-09. Changed on 2026-12-29: decision 3 (a sign-in is bound to its browser) and decision 7 (see [Linking to an existing account](#linking-to-an-existing-account)).

## Context

[ADR 0001](0001-authentication-strategy.md) establishes JWT + httpOnly cookie relayed by the Next BFF. [ADR 0003](0003-authentication-users-production.md) covers email/password; THP SSO was deferred. The landing login card requires "Continue with Google".

## Decision

1. **OAuth 2.0 authorization code + PKCE flow** on the Fastify API (official Google endpoints, config via `@fastify/oauth2` `GOOGLE_CONFIGURATION`).
2. **Same-origin web callback**: URI registered in Google Cloud Console points to BFF `GET /api/auth/google/callback`; BFF relays to API and propagates `Set-Cookie` (ADR 0001 pattern unchanged).
3. **CSRF state**: signed (`JWT_SECRET`), valid for 10 minutes. It embeds the PKCE `code_verifier` and who may come back with it. Before 2026-12-29 a sign-in state was accepted from any browser, so a person could be signed in to someone else's account without noticing (login CSRF).
   - **Sign-in: the browser that started it.** `GET /auth/google` puts a random nonce in the cookie `google_oauth` (httpOnly, `SameSite=Lax`, `Secure` in production, 10 minutes, sent to the callback path only). The state holds only the SHA-256 hash of the nonce. If the cookie is missing or does not match, the callback redirects to `/?auth_error=oauth_failed` without calling Google. Once matched, the cookie is cleared.
   - **Connecting from a profile: the member.** The state holds their id, and their session must come back. This flow does not use the cookie.
   - The BFF relays the cookie both ways, so it belongs to the web origin: there is still no cross-domain API/web OAuth cookie.
   - A browser has one sign-in in progress at a time: starting a second one, for example in another tab, makes the first one fail.
4. **`oauth_accounts` table**: link `(provider, provider_account_id)` → `users.id`.
5. **Nullable `users.password_hash`**: OAuth-only accounts without local password.
6. **First Google login**: auto-create (`role: student`, `email_verified_at` set); if `cguAcceptedAt` missing → redirect `/onboarding` (minimal profile + legal acceptance via `POST /legal/accept`).
7. **Existing email**: link the Google account only when the address of the existing account is proven (`users.email_verified_at`). Otherwise refuse, and ask the member to connect Google from their profile.
8. **No NextAuth**: API remains sole source of `access_token` JWT.

## Linking to an existing account

Until 2026-12-29, a Google sign-in was linked to any account with the same address. But sign-up, with a passkey or a password, stores the address as typed and never checks it. The account could belong to someone else, who could still open it.

**Rule: an address gives access to an account only once a member proved that it is theirs.** `users.email_verified_at` stores that proof.

| Account with the address | `email_verified_at` | Google sign-in with this address |
|---|---|---|
| Created by Google | Set at creation | Found by its Google id. Another Google account with the same address is linked, as before |
| Passkey or password, address typed at sign-up | Null | Refused: `/login?auth_error=google_account_exists` |
| Same, after connecting Google with the same address from the profile | Set then | Found by its Google id |
| Passkey without address (`<uuid>@passkey.local`), seeds (`*@dev.local`) | Null | Never happens: Google cannot present these addresses |

- **Connecting from the profile** (`GET /me/google/connect`): the member is signed in, so the two addresses may differ. The session that comes back must be the one that left. One Google account per member, one member per Google account. It uses the same callback URL as the sign-in: nothing to add in the Google console.
- **The first account keeps the address**, because `users.email` is unique and nothing is moved automatically. If the address is not theirs, its owner cannot use Google with it until the team frees it: [runbook](../deployment/runbooks/free-account-email.md). They can still sign up with a passkey, without an address.
- **Connecting Google no longer recovers a lost passkey** for a member who only typed their address. They must have connected Google before.
- **Sessions** opened by Google carry the account id, as for passkeys (ADR 0006 §3), no longer the address. A freed address cannot lead an old session to the new account.
- No e-mail is sent to prove an address ([ADR 0006](0006-authentication-passkeys.md) cancelled phase 3b). If that comes back, it must set the same column.

Options not kept: let the person choose on a page between linking and taking the address back (more code, and old content stored by address to move); always create a second account that takes the address (members who typed their own address would end up with two accounts).

## Environment variables (API)

| Variable | Description |
|----------|-------------|
| `GOOGLE_CLIENT_ID` | OAuth 2.0 Web client (Google Cloud Console) |
| `GOOGLE_CLIENT_SECRET` | Associated secret |
| `OAUTH_GOOGLE_CALLBACK_URL` | **BFF** callback URI (e.g. `http://localhost:3000/api/auth/google/callback`) |
| `WEB_APP_URL` | Web origin for post-login redirects (e.g. `http://localhost:3000`) |

Without these variables, `GET /auth/google` responds `503 oauth_not_configured`.

## Runbook — Google Cloud Console

1. [Google Cloud Console](https://console.cloud.google.com/) → All-Aboard project.
2. **APIs & Services → OAuth consent screen**: External (or Internal if Workspace), scopes `openid`, `email`, `profile`.
3. **Credentials → Create credentials → OAuth client ID → Web application**.
4. **Authorized JavaScript origins**: `http://localhost:3000`, web staging/prod URLs.
5. **Authorized redirect URIs** (exact match):
   - `http://localhost:3000/api/auth/google/callback`
   - `https://<web-domain>/api/auth/google/callback` per environment
6. Copy Client ID and Client Secret to Dokploy / API `.env`.

## Consequences

- Migration `0015_oauth_accounts.sql` (replaces `0012_oauth_accounts.sql`, which was missing from the Drizzle journal and never applied).
- Migration `0048_user_email_verified.sql`: adds `users.email_verified_at`, set for accounts already linked to a Google account with the same address.
- API routes: `GET /auth/google/config`, `GET /auth/google`, `GET /auth/google/callback`, `GET /me/google`, `GET /me/google/connect`. `/auth/google` and its callback had been missing from `app.ts` since a merge of 2026-06-17 (`e52c7e3`), and answered 404 until 2026-12-29.
- BFF routes: `GET /api/auth/google`, `GET /api/auth/google/callback`, `GET /api/me/google`, `GET /api/me/google/connect`.
- UI: Google button on the sign-up page, hidden until `GET /auth/google/config` says that the keys are set; `/onboarding` page for new OAuth accounts; Google section on `/profile`; message on `/login` when the link is refused.

## Links

- [ADR 0001](0001-authentication-strategy.md)
- [ADR 0003](0003-authentication-users-production.md)
- [ADR 0006](0006-authentication-passkeys.md)
- [Deployment matrix](../deployment/environment-variables.md)
- [Runbook: free an address](../deployment/runbooks/free-account-email.md)
