# Merging `launch` into `main`

For: Gangotri. Written 14 December 2026.

The work on `launch` is wanted and should go live. It is not live yet: none of its 8 migrations are on the production database, and the site is built from `main`. This note lists what has to happen, in order.

A backup of `main` as it was before the merge is on the branch `backup/main-2026-12-14`.

## 1. Merge `main` into `launch`

`main` has 5 commits that `launch` does not:

| Commit | What it is |
|---|---|
| `e3a6fc6` | Hexagon chart spec for developers; PDF note in `CLAUDE.md` corrected |
| `9af996d` | Spec for unproven lower stages (`docs/unbroken-stage-spec.md`, not built yet) |
| `56d8808` | Same spec: proof confidence kept apart from shown confidence |
| `bfed55d` | Per-program checkpoint setup. **Already applied to the production database.** |
| `7ae64d2` | `CLAUDE.md`: only the Merstra admin creates or deletes programs (matches your migrations) |

```bash
git checkout launch
git pull
git merge origin/main
```

## 2. Resolve the 6 conflicts

- `docs/hexagon-chart-spec.md`
- `src/ops/api.ts`
- `src/pages/manager/cohort.tsx`
- `src/pages/manager/gaps.tsx`
- `src/pages/manager/profiles.tsx`
- `src/pages/manager/startups.tsx`

Most of the conflicts come from one change on `main`: checkpoint names are no longer read from the fixed label map. Pages use the `useCheckpoints()` hook (`src/lib/checkpoints.ts`) or `checkpointLabel(type, setup)` / `enabledCheckpoints(setup)` (`src/founder/api.ts`). An Evaluation-only program then shows "Evaluation" in place of "Benchmark", and switched-off checkpoints stay hidden. Keep your layout and features, and use these helpers for checkpoint names and lists. `CHECKPOINT_OPTIONS` was removed from `src/manager/shared.tsx`.

The rules for the setup are in `CLAUDE.md` under Checkpoints and in `docs/scoring.md` under "Checkpoint setup per program".

## 3. Rename one migration

Both branches have a migration with the timestamp `20261214120000`:

- `main`: `20261214120000_checkpoint_setup.sql` (already applied to production, so keep this name)
- `launch`: `20261214120000_startup_import.sql`

Rename `startup_import` to a later timestamp. It has to sort after every migration on `main`. Git does not report this clash; the Supabase migration tool fails on it.

## 4. Use the checkpoint helpers on your new pages

The founder profile page (`/founder/profile`) and any other page added on `launch` that names or lists checkpoints should use the helpers above. Test it with a program set to Evaluation only: no page should show "Benchmark", "Midline" or "Endline" for that program.

## 5. Run every check

```bash
npm run typecheck
```

```bash
npm test
```

```bash
npm run check:banned
```

```bash
npm run build
```

```bash
npm run check:bundle
```

All of your tests and all of the tests from `main` must pass together.

## 6. Migrations: staging first, then production

Apply the migrations from `launch` (with the renamed file) to the staging project and test there. Production already has `checkpoint_setup`; apply only the migrations it does not have.

Check that both these still work together on staging:

- your column-limited program updates (`20261213140000_programs_update_columns.sql`);
- `set_checkpoint_setup`, which is security definer and changes `checkpoint_setup` outside the column grant. Managers and customer admins must still be able to switch Midline and Endline on and off. A direct `update programs set checkpoint_setup = ...` must still be refused.

## 7. Pull request into `main`

Open a pull request from `launch` into `main` for review. Don't push directly to `main`.

## Before the merged site goes live

- **Build variables.** The built-in Supabase URL and key were removed, so `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` must be set wherever the build runs. Without them sign-in shows "Sign-in is not configured".
- **Edge functions.** Deploy the updated `pave` function and the new `lead` function. Production currently runs the `pave` function from `main`, which adds the "Evaluation" label to checkpoint emails (`labelFor` in `supabase/functions/pave/index.ts`, `cp()` in `emails/templates.ts`). Keep that in the merged version.
- **Secrets.** Set the dispatch secret for the scheduled email job, plus the Brevo, Resend and Turnstile keys the enquiry form needs.
- **Hosting.** Upload the new `dist/`, including `.htaccess`, to Hostinger.

## Still open (not part of this merge)

- `docs/unbroken-stage-spec.md` is not built. Merstra still has to decide whether written answers count as proof for Stages 2 and 3.
