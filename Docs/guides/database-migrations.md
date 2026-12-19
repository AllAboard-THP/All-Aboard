# Database migrations (Drizzle)

Migrations live in `apps/api/drizzle/` (one SQL file each) and are listed in `apps/api/drizzle/meta/_journal.json`. The API runs them at startup (`apps/api/src/migrate.ts`); CI runs `pnpm --filter api run db:migrate`.

## How Drizzle decides what to run

Drizzle does **not** compare file names or hashes. It reads the `when` timestamp of the **last applied** migration in `drizzle.__drizzle_migrations`, and runs every journal entry whose `when` is **greater**. An entry older than the last applied one is skipped silently, even if it never ran.

## The trap: two branches with migrations, merged out of order

1. Branch A adds `0026_*` (`when` = T1). Branch B adds `0027_*` (`when` = T2 > T1).
2. B is merged first and deployed: the environment's last applied `when` becomes T2.
3. A is merged and deployed: T1 < T2, so `0026_*` is **skipped**. Its tables never exist on that environment.
4. The next migration that depends on them fails at startup, and the API does not start.

This happened on dev in December 2026 (#241 and the projects slices): `0026_projects` was skipped, then `0029_project_votes` failed on `relation "public.projects" does not exist`. Fixed by `0028b_projects_catch_up`, which replays the idempotent statements of `0026_projects` with a `when` between `0028` and `0029`.

Staging and production are not affected by this kind of skip when they receive all the migrations in one promotion: they run them in journal order.

## Rules

- **Before merging a branch with a migration**, check `_journal.json` on `Dev`: your entry's `when` must be greater than every `when` already on `Dev`. If not (another branch merged a newer one meanwhile), re-stamp yours with a later `when`, move it to the end of the journal, and rename the file with the next free number.
- Write migrations idempotently (`IF NOT EXISTS`, `DO $$ … EXCEPTION WHEN duplicate_object …`), so a catch-up can replay them safely.
- If a skip already happened on an environment, add a catch-up migration that replays the skipped statements, with a `when` after the environment's last applied entry and before any migration that depends on it. Do not edit a migration that already ran anywhere.
- To see what an environment applied: `select id, created_at from drizzle.__drizzle_migrations order by created_at;` and compare `created_at` with the journal's `when` values.
