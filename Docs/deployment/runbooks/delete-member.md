# Runbook: delete a member

For a member who asks for it, or an account without a sign-in for 2 years. The privacy policy promises both, and an answer within one month. There is no button in the app: an admin of the server runs a command.

**Never delete the row in `users` by hand.** It leaves the requests, replies, likes and bookmarks of the member, their files, and the summaries that quote them.

## 1. Check the request

- **It must come from the member.** An email proves it only when it comes from the address of the account, and that address was proven (`email_verified_at` is set). Otherwise, ask for something only the member can do, such as a word of your choice in the headline of their profile.
- Tell them what cannot come back: everything they wrote, and what other people attached to it (next step).
- What is on Intuition stays there: the address of their profile, which then shows nothing.

## 2. Look at what would go

In Dokploy, open the terminal of the **API** application of the environment. Not the logs, nor a schedule: they would keep the name. It opens in `/`, so give the full path.

```bash
node /app/apps/api/dist/scripts/delete-member.js person@example.com
```

It takes an email, an id or the address of a profile, and **deletes nothing**. It lists their content, then what other people lose with it, and gives the command of step 3. Read above all:

| Line | What it means |
| --- | --- |
| `open report(s) involve this member` | Handle them first: the copies of the reported messages go too |
| `missions validated by them` | Other members lose these validations from their profile |
| `contributors of their projects` | The projects go, for the whole team |

If that is too much for the others, talk to the member first: a project or a mission can matter to several people.

## 3. Delete

```bash
node /app/apps/api/dist/scripts/delete-member.js <id> --delete
```

It takes the id only, as step 2 shows it. All or nothing: on any error, nothing is deleted, and the same command can run again.

| Message | What to do |
| --- | --- |
| `This member is an admin` | Take the role away in Admin > Users, then start again |
| `Nothing was deleted: <table>.<column> would still name this member` | A table was added without this command knowing it. Add it to `services/delete-member.ts`, with its test |
| `Cannot find module` | Either the path is not the full one, or this is the terminal of the Web application |
| An S3 error | The storage did not answer. Nothing was deleted in the database; run it again |

## 4. Afterwards

- Run step 2 again: it must say `No member matches`.
- **Reload the Web application in Dokploy.** The site keeps the feed, requests, resources and subjects in its container. Without a reload, the first visit to each of these pages can still show the member, even hours later; only the next one is right (seen on dev, 2027-01-02).
- Their session is dead at once. A browser that has seen their photo may keep it for a day.
- A summary that quoted them is written again within seconds, when `AI_SUMMARY_ENABLED` is on. Otherwise it is gone.
- Backups keep them until they expire, 30 days at most.
- **Dev and staging**: the demo accounts come back at the next start of the API.
- Answer the member.

## Accounts without a sign-in for 2 years

The first ones are due two years after the opening. In `psql`, this lists the accounts whose passkeys have not been used:

```sql
SELECT u.id, u.created_at::date, max(c.last_used_at)::date AS last_sign_in
FROM users u JOIN webauthn_credentials c ON c.user_id = u.id
WHERE u.role <> 'admin' AND u.created_at < now() - interval '2 years'
  AND NOT EXISTS (SELECT 1 FROM oauth_accounts o WHERE o.user_id = u.id)
GROUP BY u.id
HAVING coalesce(max(c.last_used_at), u.created_at) < now() - interval '2 years';
```

It leaves out the members who can sign in with Google: that sign-in leaves no date yet, and has to before the first deadline. Then steps 2 to 4, one account at a time.
