# Production checklist

Everything to do before, during and after the first promotion of `staging` to `main`. Written on 2027-01-02 from what runs on dev and staging, and from a rehearsal of the first production start on an empty database.

**Today**, `allaboard.fr` serves the "under construction" page of May 2026. Its API has no database code, so nothing there needs to be kept.

Three rules:

- **`main` deploys itself.** A merge, or a plain push, puts everything online within minutes. Nothing goes to `main` before steps 1 to 5 are done.
- **Variables come before the merge.** With incomplete storage keys, the API refuses to start. Without the `WEBAUTHN_*` variables, nobody can sign up.
- **Secrets stay in Vaultwarden and Dokploy**, never in Git or chat.

## 1. Decisions

- [ ] **Who publishes the site**: name, and for an association or a company its address, number, phone and publication director ([#371](https://github.com/AllAboard-THP/All-Aboard/pull/371), `PUBLISHER`)
- [ ] **How long backups are kept**: 30 days at most, as the privacy policy says, or change the policy
- [ ] **Google sign-in at the opening, or later.** Without it, a member who loses their only passkey loses their account
- [ ] **Profiles and help requests in search engines**: allowed today, and the privacy policy says so
- [ ] **A mission author who leaves**: today, the validations they gave disappear from the profiles of the participants

## 2. GitHub

- [ ] Close [#147](https://github.com/AllAboard-THP/All-Aboard/pull/147): its title speaks of a small doc change, but it goes from `Dev` to `main` and would put everything online
- [ ] Protect `main`: a pull request required, with the checks `verify`, `test` and `e2e` green, and no direct push

## 3. Staging, with the exact version to promote

- [ ] The legal texts ([#371](https://github.com/AllAboard-THP/All-Aboard/pull/371)) are complete, read by someone who knows the law, and merged
- [ ] `Dev` promoted to `staging`, CI green, API started without error
- [ ] Sign-up with a passkey, on a computer and on a phone, then from a second device added on the profile
- [ ] A mission from end to end with two accounts: posted, applied for, accepted, validated
- [ ] A help request: a close title shows the requests already asked, and posting still works
- [ ] A voice message and a camera message, played from the other account
- [ ] **A notification received on a real phone.** Nobody has checked one so far
- [ ] A throwaway account with a profile photo and an image sent in the chat, [deleted](runbooks/delete-member.md): photo and image answer 404. On dev, this was only checked with an account that had no file

## 4. Around the site

### Cloudflare

- [ ] **Always use HTTPS**: `http://allaboard.fr` answers without redirecting, and passkeys do not work there
- [ ] `www.allaboard.fr` redirects to `allaboard.fr`: it answers 404
- [ ] A rate limit on the sign-up, which has none in the app: `/api/auth/passkey/register/*` on the site, `/auth/passkey/register/*` on the API
- [ ] The R2 bucket `allaboard-media-prod`, **European Union** jurisdiction, no public access, with a token limited to it ([setup](message-media-storage.md#cloudflare-r2-deployed-environments)). The jurisdiction cannot be changed later
- [ ] A second R2 bucket for the backups, European Union too, with its own token

### Backups

There are none today, in any environment.

- [ ] Dokploy: the backup bucket added as an S3 destination
- [ ] Production Postgres (database `allaboard`): a backup every night, the 30 latest kept
- [ ] The same on staging, run once by hand, then **restored into another database**: the number of users is the same. A backup that was never restored proves nothing
- [ ] Someone is told when a backup or a deployment fails (Dokploy → Notifications)

### People

- [ ] The mailbox `contact@allaboard.fr` exists and someone reads it. Requests about personal data must be answered within one month
- [ ] The server is in the European Union (Hetzner console). If not, complete the part of the privacy policy about transfers

## 5. Production variables (Dokploy)

Add the missing lines by hand, in the Environment tab. Do not replace the block: it already holds `DATABASE_URL` and `JWT_SECRET`, set on 2026-10-07.

### API

- [ ] Environment and sign-in. The passkeys are tied to `WEBAUTHN_RP_ID`: changing it later locks every member out

  ```text
  APP_ENV=production
  WEBAUTHN_RP_ID=allaboard.fr
  WEBAUTHN_RP_NAME=All-Aboard
  WEBAUTHN_ORIGINS=https://allaboard.fr
  WEB_APP_URL=https://allaboard.fr
  ```

- [ ] Files

  ```text
  AVATAR_PUBLIC_BASE_URL=https://api.allaboard.fr/uploads/avatars
  MESSAGE_MEDIA_STORAGE=s3
  S3_ENDPOINT=https://ff2e13bece310944bfbccdc0546cf1da.eu.r2.cloudflarestorage.com
  S3_REGION=auto
  S3_BUCKET=allaboard-media-prod
  S3_ACCESS_KEY=…
  S3_SECRET_KEY=…
  ```

- [ ] Notifications, with a key pair of its own ([how](environment-variables.md#chat-web-push-api)). Changing it later cuts every subscription

  ```text
  VAPID_PUBLIC_KEY=…
  VAPID_PRIVATE_KEY=…
  VAPID_SUBJECT=https://allaboard.fr
  ```

- [ ] If Google is on at the opening: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `OAUTH_GOOGLE_CALLBACK_URL=https://allaboard.fr/api/auth/google/callback` ([setup](../adr/0007-oauth-google-sso.md)). Until then, the sign-up page hides its button
- [ ] **Neither `DEV_SEED_PASSWORD` nor `MVP_LOGIN_PASSWORD`.** With either one, each start creates the demo accounts, one of them an admin, and their content

### Web

- [ ] The three lines

  ```text
  APP_ENV=production
  API_URL=http://app-navigate-1080p-pixel-mwghym:4000
  PUBLIC_API_URL=https://api.allaboard.fr
  ```

### Off at the opening

Nothing to set. Each one can be turned on later, by itself.

| What | Meanwhile |
| --- | --- |
| Intuition (`INTUITION_PUBLISHER_PRIVATE_KEY`) and member accounts (`AA_*`) | +1s and validations wait in the database. Turning it on publishes all of them, for good |
| AI help for the project form (`AGENT_URL`) | The form has no button |
| Verified GitHub repositories (`GITHUB_CLIENT_ID`…) | Everything about it stays hidden |

## 6. The day

- [ ] A pull request from `staging` to `main`, CI green, merged as a merge commit. API and Web deploy by themselves
- [ ] The log of the API says, in this order: `s3 bucket allaboard-media-prod reachable`, `skipping user/demo seed`, `push: on`, `avatars: upload on`, `api listening`
- [ ] The addresses answer as expected. These commands only read:

  ```bash
  SITE=https://allaboard.fr API=https://api.allaboard.fr
  code() { curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' "$@"; }
  json() { curl -s -H 'content-type: application/json' "$@"; echo; }

  code http://allaboard.fr/             # 301 https://allaboard.fr/
  code https://www.allaboard.fr/        # 301 https://allaboard.fr/
  code "$SITE/feed"                     # 200
  json "$API/health"                    # certificationPublisher and memberAccounts: off
  json "$API/feed" | grep -o '"total":[0-9]*'    # "total":0, so no demo content
  json "$API/push/config"               # "enabled":true
  json -d '{}' "$API/auth/login"        # password_auth_disabled
  code "$API/docs"                      # 404
  json -d '{}' "$API/auth/passkey/login/options" | grep -o '"rpId":"[^"]*"'   # allaboard.fr
  curl -s "$SITE/legal/mentions" | grep -o 'Hetzner Online\|avant l’ouverture' | sort -u   # Hetzner Online alone: the publisher is named
  ```

- [ ] **The first admin.** Sign up on the site with a passkey **and an email**, then in `psql` on the production database:

  ```sql
  UPDATE users SET role = 'admin', updated_at = now()
  WHERE email = 'person@example.com' RETURNING id, role;
  ```

  One row. The Admin menu shows after a reload. The next admins are made from Admin > Users
- [ ] A second device added to the admin account: losing its only passkey would lock it out
- [ ] A scheduled job `media-gc` on the production API, as on dev and staging: `30 3 * * *`, `cd /app/apps/api && node dist/scripts/media-gc.js`
- [ ] The first nightly backup is there the next morning

## 7. The first members

- [ ] A few real missions and help requests: the lists start empty. Subjects and skills are created by the API
- [ ] **Recruiters get the mentor role by hand**, in Admin > Users. They sign up as students, and a student cannot post a mission

## Going back

| When | How |
| --- | --- |
| Before the first member | Revert the merge commit on `main` with a pull request. The old page comes back, and it does not use the database |
| After | The code can go back, the migrations cannot. Take a backup by hand **before every promotion**. If a migration is at fault, restore it: what was written since is lost |

If the API does not start, its log gives the reason on the last lines: most often a missing variable.

## Can wait

- Dev and staging can be indexed by search engines, with their demo profiles.
- A sign-in with Google leaves no date, which the deletion of accounts unused for 2 years will need.
- Dev, staging and production share one server. It is far from full (3 GB of memory out of 16, disk at 20 %), but one outage stops all three.
- The files in R2 have no copy elsewhere.
