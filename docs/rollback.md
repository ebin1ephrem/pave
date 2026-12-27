# Rolling back the PAVE launch

The source for every step and command here is `docs/production-deploy.md`. Its section 7 is the short rollback table; this file is the plan to follow under pressure.

Production Supabase project ref: `osgporxbqlmrufqyborv`. The site is hosted on Hostinger and built from `main`.

This file holds no secrets and no contact details. Phone numbers, logins and keys are in the Merstra Bitwarden vault.

## Fill in on deploy day

Fill this in before the merge (deploy doc, step 1.5).

- Last known good commit: ____
- Latest backup time (Database → Backups): ____
- Deploy started at (UTC): ____

## Who decides, who does it

| Role | Person | What they do |
|---|---|---|
| Decides | Ebin | Decides whether to roll back, and which part. Merges the revert pull request on `main` (only Merstra merges into `main`). |
| Does | Gangotri | Carries out the steps below, reports each one done, and writes down what was changed and when. |

Rules:
- Roll back only the part that failed (deploy doc, section 6). A failed smoke test points to one step.
- Say in the team channel before each step and after it.
- Nobody pastes a secret into chat, a ticket or this file. Values come from Bitwarden or the dashboards.

## 1. Front end (Hostinger)

1. On GitHub, open the merged `launch` → `main` pull request and press **Revert**. This opens a new pull request that undoes the merge.
2. Ebin reviews and merges it. Nobody pushes straight to `main`.
3. Hostinger redeploys from `main`. Wait for it to finish.
4. Alternatively, redeploy the last known good commit (above) in Hostinger.
5. Check, as in deploy doc section 5.3:
   - the site loads;
   - an unknown path shows the not-found page;
   - every Supabase call goes to `osgporxbqlmrufqyborv`.

Migrations stay. The old site works with them, except for founder consent after migration #26.

## 2. Edge functions (`pave` and `lead`)

On a trusted machine:
1. Check out the last known good commit.
2. Deploy both functions with the same commands as the launch:
   Read the CLI's Target line and check it says osgporxbqlmrufqyborv before answering Yes.
   1. `npx supabase functions deploy pave --no-verify-jwt --project-ref osgporxbqlmrufqyborv`
   2. `npx supabase functions deploy lead --no-verify-jwt --project-ref osgporxbqlmrufqyborv`
3. Check the Edge Function logs for "configuration error" lines.

Two cautions:
- Keep the new `lead` if migration #27 is applied. The old `lead` does not know the privacy request columns.
- After migration #30, the old `pave` breaks adding a co-founder and the account lookups. Do not go back to it while #30 stays.

## 3. Database

**Migrations are forward-only. There are no down migrations.**

**Never run `supabase db push` against production.** Production's migration history has different timestamps, so `db push` would try to run every migration again.

To undo a change:
1. **A migration failed in its transaction:** it left nothing behind. Fix it and run it again.
2. **A migration applied but causes trouble:** write a new, reviewed migration that undoes or fixes it. Never edit a migration that has been applied.
3. **To stop all scheduled email at once:** read the job ids first, then run in the SQL editor:
   ```sql
   select cron.unschedule('pave-dispatch-hourly');
   select cron.unschedule('pave-reminders');
   ```
4. **Restore the Supabase backup only as a last resort.** Ebin decides. A restore:
   - **loses everything written since the backup**: answers, evidence records, scores, overrides, consent records, invitations and sign-ups;
   - **does not bring back storage files** (evidence uploads and logos). They are not in database backups. Files uploaded after the backup stay in storage with no database row pointing at them, and files deleted since are gone.

## 4. Email

**Resend fails: switch to Brevo.** This is instant and needs no redeploy.
1. In the production project, open Edge Functions → Secrets.
2. Set `EMAIL_PROVIDER` to `brevo`. `BREVO_API_KEY` must be set.
3. Service emails go through Brevo again. Brevo adds its own Unsubscribe header: a founder who presses it is blocked from every later email, sign-in included. Keep this fallback short.
4. Sign-in emails follow the Auth SMTP setting, not this switch.

**Switch back to Resend** once it works again: unset `EMAIL_PROVIDER`, or set it to `resend`.

Never rotate `UNSUBSCRIBE_SECRET` once reminder emails are out. Restore other secrets from Bitwarden if one was changed by mistake.

## 5. Sign-ups

The setting is in the production project, under Authentication → Sign In / Providers → "Allow new users to sign up".
- **Off** is the launch setting (deploy doc section 3, the steps for migration #30, step 4). Only invited people can sign in.
- **To open sign-ups** (only if Ebin decides, for example while invitations are failing): turn it on. Anyone with an email address can then request a sign-in link.
- **To close them again:** turn it off. Then test both:
  1. Invite a new test address and confirm its first sign-in works.
  2. Request a sign-in link for an address that was never invited and confirm it is refused.

## 6. Google Analytics on the public site

Analytics runs only when the build variable `VITE_GA_MEASUREMENT_ID` is set, and only after a visitor accepts cookies.
1. To switch it off, remove the variable in Hostinger.
2. Rebuild. With no ID, the site loads no analytics code at all.

## After a rollback

- Write down what was rolled back, when, by whom and why. Note the commit, the backup time and the secrets touched (names only).
- Run the deploy doc's smoke tests (section 6) for the parts that changed.
