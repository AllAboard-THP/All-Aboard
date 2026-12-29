# Runbook: free the address of an account

For someone who cannot sign in with Google because another All-Aboard account holds their address ([ADR 0007](../../adr/0007-oauth-google-sso.md#linking-to-an-existing-account)). That account keeps its passkeys and its content, and only loses the address.

## 1. Check the request

- **It must come from the address itself.** A sender name can be forged: write to the address, and wait for the answer from there.
- Ask first whether the account could be theirs. If so, they sign in with their passkey and connect Google from the profile: nothing to free.

## 2. Look at the account

In `psql`, on the database of the environment:

```sql
\set email 'person@example.com'

SELECT u.id, u.created_at, u.role, u.email_verified_at,
       (SELECT count(*) FROM webauthn_credentials c WHERE c.user_id = u.id) AS passkeys,
       (SELECT count(*) FROM oauth_accounts o WHERE o.user_id = u.id) AS google_accounts
FROM users u
WHERE u.email = lower(:'email');
```

Stop, and talk about it in the team, when:

- `email_verified_at` is set: a member already proved that the address is theirs;
- `passkeys` and `google_accounts` are both 0: the account signs in with this address and a password, and would be locked out;
- `role` is `mentor` or `admin`: check with that member first.

## 3. Free the address

The first four updates move old content stored under the address to the account id. The last one does nothing if the address was proven in the meantime.

```sql
BEGIN;
SELECT id AS account FROM users
WHERE email = lower(:'email') AND email_verified_at IS NULL FOR UPDATE \gset

UPDATE help_requests SET author_id = :'account' WHERE author_id = lower(:'email');
UPDATE responses SET author_id = :'account' WHERE author_id = lower(:'email');
UPDATE likes SET user_id = :'account' WHERE user_id = lower(:'email');
UPDATE bookmarks SET user_id = :'account' WHERE user_id = lower(:'email');
UPDATE users SET email = id || '@passkey.local', updated_at = now()
WHERE id = :'account' AND email_verified_at IS NULL;
```

If the last line says `UPDATE 1`, run `COMMIT;`. Anything else, an error included: `ROLLBACK;`.

## 4. Afterwards

The person signs in with Google again: a new account is created with their address. Tell the holder of the first account, if there is a way to reach them, that its address was removed.
