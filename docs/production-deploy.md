# Deploying PAVE to production

Production Supabase project ref: `osgporxbqlmrufqyborv`. The site is hosted on Hostinger and built from `main`.
This file names secrets and variables only. Values live in the Supabase dashboard, Supabase Vault, Hostinger and a password manager, never in git, chat or this file.

Work through the steps in order. Do not start a step until the one before it is done and checked.

## 1. Before anything

1. CI is green on the latest `launch` commit: typecheck, tests, `validate:framework`, `check:banned`, build and `check:bundle` (`.github/workflows/ci.yml`).
2. The pull request from `launch` into `main` is open, reviewed and ready to merge. Do not merge it yet (step 5).
3. Legal text is final: the Privacy Policy and Terms of Use (`src/site/legal-content.ts`, last updated 24 December 2026) are word for word `docs/legal-source/privacy.md` and `terms.md`, and the consent notice (`src/content/consent.ts`, notice version `2026-12-24`) matches the Privacy Policy. Founders who accepted an earlier notice see the notice once more at their next sign-in.
4. Email sender ready: Resend sends every service email (invitations, reminders, evidence requests, lead staff notifications, visitor confirmations, privacy request notifications) and, through Supabase Auth's SMTP setting, the sign-in emails.
   - `getpave.si` is verified in Resend (SPF and DKIM records added in DNS and shown as verified).
   - A production Resend API key exists and is stored in the password manager.
   - Brevo stays for newsletters and for the CRM contact sync of demo and sample leads only. Brevo adds its own Unsubscribe header to anything it sends, and a founder who presses it is blocked from every later email, sign-in included. That is why service email moved to Resend.
   - Resend's free plan stops at 100 emails a day. Past that, emails fail with `daily_quota_exceeded` in the logs and show as `failed` in the outbox. Check the plan against the expected invitation volume before a large cohort is invited.
5. Backup:
   1. Confirm the production project's backups in the dashboard (Database → Backups). Note the time of the latest one.
   2. If point-in-time recovery is not on, take a manual dump from a trusted machine, for example `supabase db dump --linked` into a file stored outside git.
   3. Write down the current `main` commit hash. This is the site and function version to return to on rollback.
6. A quiet time is chosen: not between 03:00 and 04:00 UTC (the daily reminder job runs at 03:30 UTC, 09:00 IST).
7. A test founder, a test manager and a test inbox you control are ready for step 6.

**Rollback:** nothing has changed yet.

## 2. Supabase production secrets

Set these under Edge Functions → Secrets on the production project.
- `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are provided by Supabase. Do not set them.
- **NEW** means: generate a fresh random value for production (for example `openssl rand -hex 32`). Never copy it from staging.

| Name | Used by | What it is for | New for production? |
|---|---|---|---|
| `RATE_LIMIT_SALT` | pave, lead | Salt for hashed IPs and emails in the rate limiter. Without it, `lead` refuses every form. | **NEW** |
| `DISPATCH_SECRET` | pave | Proves the scheduled email jobs to the function. Without it, dispatch is refused. | **NEW** |
| `UNSUBSCRIBE_SECRET` | pave | Signs the unsubscribe links in reminder emails. Set it once and keep it: changing it breaks links already sent. | **NEW** |
| `TURNSTILE_SECRET_KEY` | lead | Cloudflare Turnstile server key. Without it, `lead` refuses every form (fail closed). | **NEW**: a production widget for `getpave.si` |
| `ALLOWED_ORIGINS` | pave, lead | Origins the browser may call from: the production site only. | Production value |
| `SITE_URL` | pave | Base address for links in emails. | Production value |
| `EMAIL_FROM` | pave, lead | Sender of every service email. Must be an `@getpave.si` address: with any other address, Resend sending stops and the logs show "Email configuration error". | Production value |
| `RESEND_API_KEY` | pave, lead | Sends every service email through Resend. Without it no service email goes out (the logs name the missing setting), and invitations fall back to Supabase's own sign-in email. | **NEW**: the production Resend key |
| `EMAIL_PROVIDER` | pave, lead | Optional. Leave it unset (or `resend`) for Resend. Set it to `brevo` only as an emergency fallback: sending then goes back through Brevo's transactional API, with Brevo's unsubscribe problem. | **NEW**: leave unset |
| `BREVO_API_KEY` | lead (and pave only when `EMAIL_PROVIDER` is `brevo`) | Adds demo and sample leads to the Brevo CRM (never privacy requests). Sends email only when `EMAIL_PROVIDER` is `brevo`. | Production key |
| `NOTIFY_TO` | lead | Staff inbox for demo, footer and contact leads. Use a shared mailbox. | Production value |
| `PRIVACY_NOTIFY_TO` | lead | Optional. Inbox for privacy requests; falls back to `NOTIFY_TO`. | Production value |
| `LEAD_DAILY_EMAIL_CAP` | lead | Optional. Daily email cap for leads (default 100). Privacy requests are never held back by it. | Optional |

Also create the two Vault secrets the scheduled jobs read (SQL editor, by hand, once):
1. `pave_project_url`: the production project URL.
2. `pave_dispatch_secret`: the same value as `DISPATCH_SECRET`.

Then check them without showing any values: `select name from vault.secrets where name in ('pave_project_url', 'pave_dispatch_secret');` must return two rows.

Also check Authentication → URL configuration:
- the Site URL is the production site;
- the redirect URLs include the production `/sign-in`.

Then set up sign-in emails through Resend, by hand in the dashboard (Authentication → Emails → SMTP Settings → enable custom SMTP):

| Field | Value |
|---|---|
| Host | `smtp.resend.com` |
| Port | `465` |
| Username | `resend` |
| Password | the production Resend API key, pasted from the password manager. Never write it anywhere else. |
| Sender email | `hello@getpave.si` |
| Sender name | `PAVE` |

Save, then send yourself a test sign-in link from the site. It must arrive from `hello@getpave.si` with no List-Unsubscribe header (in Gmail: Show original).

### 2.1 Production email

Do these in one sitting, in this order:
1. In Resend, create a separate API key named `pave-production`. Do not reuse the staging key.
2. Paste it straight into the Supabase production secret `RESEND_API_KEY` (Edge Functions → Secrets). Never paste it into chat, a file or this document.
3. Set the production secret `EMAIL_FROM` to `PAVE <hello@getpave.si>`.
4. Set Auth custom SMTP (Authentication → Emails → SMTP Settings) as in the table above:
   - host `smtp.resend.com`;
   - port `465`;
   - username `resend`;
   - password: the `pave-production` key;
   - sender email `hello@getpave.si`;
   - sender name `PAVE`.
5. Under Authentication → Emails → Templates → Magic Link:
   - set the subject to "Your PAVE sign-in link";
   - paste the PAVE Magic Link template body. It is not kept in this repository; use the approved version.
6. Send one test sign-in to the test inbox. It arrives from `hello@getpave.si` with the subject "Your PAVE sign-in link", and the link signs in once.

**Emergency fallback to Brevo:** set `EMAIL_PROVIDER` to `brevo` (with `BREVO_API_KEY` set) and service emails go through Brevo again, with no code change. Sign-in emails follow the SMTP setting above, not this switch. Set `EMAIL_PROVIDER` back to unset once Resend works again.

**Rollback:** setting a secret changes nothing until a function reads it. To undo, restore the earlier value from the password manager. Do not rotate `UNSUBSCRIBE_SECRET` after reminder emails have gone out. To undo the SMTP step, turn custom SMTP off again; sign-in emails then come from Supabase's built-in sender, which is rate-limited and not meant for production.

## 3. Migrations

**Never run `supabase db push` against production.** Production's history was written by the dashboard with different timestamps, so `db push` would try to run every migration again (see `docs/merge-handover.md` section 3).

### 3.1 Read the history first (read-only)

```sql
select version, name from supabase_migrations.schema_migrations order by version;
```

Save the output with the deploy notes.

### 3.2 Rule for every migration

For each file below, in this order:
1. Run its check query.
   - If it already passes, the migration is in production, possibly under another timestamp. Do not apply it again. Note "already present (recorded as <version>)" and move on.
   - If the check passes only partly (some objects exist, others do not), stop and ask before going further.
2. If the check fails, apply that one file only:
   1. Open the file in the SQL editor and read it.
   2. Run it once as one batch. Alternatively, run `psql "$PROD_DB_URL" -v ON_ERROR_STOP=1 --single-transaction -f <file>` from a trusted machine. `PROD_DB_URL` is a local variable, never written to a file.
   3. If it errors, stop. Nothing was applied if it ran as one transaction.
3. Run the check again. It must pass before the next file.
4. Optional: record it with the repository timestamp (`supabase migration repair --status applied <timestamp> --linked`), so the history matches git from here on.

### 3.3 Files, in order

Production migrations are applied one by one, by the rule in 3.2, never with `supabase db push`.

In the checks, `fn('x')` stands for:

```sql
select count(*) > 0 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'x';
```

| # | File | Purpose | Check (read-only; must return true) |
|---|---|---|---|
| 1 | `20261116120000_baseline.sql` | Schema: tenancy, checkpoints, responses, evidence, scores, overrides, audit; RLS on every table | `select to_regclass('public.scores') is not null and to_regclass('public.audit_log') is not null;` |
| 2 | `20261116130000_lock_trigger_functions.sql` | Trigger-only functions can no longer be called directly | `select not has_function_privilege('authenticated', 'public.write_audit_log()', 'execute');` |
| 3 | `20261116140000_response_carry_status.sql` | Midline and Endline: is the previous answer still true, changed or lost | `select count(*) = 1 from information_schema.columns where table_schema = 'public' and table_name = 'responses' and column_name = 'carry_status';` |
| 4 | `20261116150000_onboarding_and_checkpoint_operations.sql` | Checkpoint windows, consent, email queue, reminders, export and delete | `select to_regclass('public.email_outbox') is not null and to_regclass('public.consents') is not null and fn('queue_due_reminders');` |
| 5 | `20261116160000_startup_members_profile_link.sql` | Founders readable together with their profile | `select count(*) = 1 from pg_constraint where conname = 'startup_members_profile_fkey';` |
| 6 | `20261126120000_record_scores.sql` | Safe score saving when two people open results at once | `select fn('record_scores');` |
| 7 | `20261126130000_review_comments_plans.sql` | Evidence review and resubmission, comments, 90-day plans | `select fn('complete_plan_action') and fn('founder_can_resubmit');` |
| 8 | `20261130120000_reports_and_branding.sql` | Stored profiles and cohort summaries, tenant logo | `select fn('report_path_readable') and fn('branding_tenant');` |
| 9 | `20261211120000_dispatch_secret_job.sql` | Daily reminder job (03:30 UTC) sends the dispatch secret from Vault | `select count(*) = 1 from cron.job where jobname = 'pave-reminders' and command like '%x-dispatch-secret%';` |
| 10 | `20261211130000_rate_limits.sql` | Rate limiter for the functions (hashed keys only) | `select to_regclass('public.rate_limits') is not null and fn('rate_limit_hit');` |
| 11 | `20261213120000_leads.sql` | Leads table for public forms, readable by Merstra admins only | `select to_regclass('public.leads') is not null;` |
| 12 | `20261213130000_programs_admin_only.sql` | Only Merstra admins create or delete programs | `select count(*) = 3 from pg_policies where schemaname = 'public' and tablename = 'programs' and ((policyname = 'programs_insert' and with_check not like '%is_tenant_admin%') or (policyname = 'programs_delete' and qual not like '%is_tenant_admin%') or (policyname = 'programs_update' and qual like '%manages_program%'));` |
| 13 | `20261213140000_programs_update_columns.sql` | Signed-in users update only allowed program columns; admin changes go through `admin_update_program` | `select fn('admin_update_program') and not has_table_privilege('authenticated', 'public.programs', 'update');` |
| 14 | `20261214120000_startup_import.sql` | Bulk startup upload | `select fn('import_startups') and fn('program_invites');` |
| 15 | `20261215120000_cofounders.sql` | Co-founders, at most 5 per startup | `select fn('add_cofounder') and fn('startup_founders');` |
| 16 | `20261216120000_audit_events_access_log.sql` | Audit events by id only; admin access log | `select to_regclass('public.admin_access_log') is not null and fn('open_startup_as_admin');` |
| 17 | `20261217120000_checkpoint_setup.sql` | Per-program checkpoint setup (production may have it as `20261214201105`) | `select count(*) = 1 from information_schema.columns where table_schema = 'public' and table_name = 'programs' and column_name = 'checkpoint_setup';` |
| 18 | `20261218120000_reports_framework_version.sql` | Profiles record their framework version and are never lost | `select count(*) = 1 from information_schema.columns where table_schema = 'public' and table_name = 'reports' and column_name = 'framework_version';` |
| 19 | `20261219120000_score_checks.sql` | Rules for what a stored score row must look like | `select count(*) = 3 from pg_constraint where conname in ('scores_evidence_lists_are_arrays', 'scores_framework_version_format', 'scores_rationale_not_empty');` |
| 20 | `20261220120000_reminders_7_3_overdue.sql` | Reminders 7 and 3 days before the due date, and once when overdue. **Extra check first (below).** | `select pg_get_functiondef('public.queue_due_reminders'::regproc) like '%overdue%';` |
| 21 | `20261220130000_dispatch_hourly_job.sql` | Hourly send of already-queued email | `select count(*) = 1 from cron.job where jobname = 'pave-dispatch-hourly';` |
| 22 | `20261220150000_remove_founder.sql` | Remove one founder from a startup | `select fn('remove_founder');` |
| 23 | `20261220160000_drop_direct_membership_delete.sql` | Founders are removed only through `remove_founder` | `select count(*) = 0 from pg_policies where tablename = 'startup_members' and policyname = 'startup_members_delete';` |
| 24 | `20261220170000_email_preferences.sql` | Email preferences and unsubscribe | `select to_regclass('public.email_preferences') is not null and fn('unsubscribe_reminders');` |
| 25 | `20261220171000_reminders_respect_preferences.sql` | Reminders skip founders who turned them off | `select pg_get_functiondef('public.queue_due_reminders'::regproc) like '%email_preferences%';` |
| 26 | `20261220180000_consent_purposes.sql` | Separate essential, research and marketing consent with a history. **Extra check first (below).** | `select to_regclass('public.consent_events') is not null and fn('my_consent') and fn('record_consent');` |
| 27 | `20261221130000_privacy_requests.sql` | Privacy requests as a new kind of lead (`request_type`, `handled_at`). **Extra check first (below).** | `select count(*) = 2 from information_schema.columns where table_schema = 'public' and table_name = 'leads' and column_name in ('request_type', 'handled_at');` |
| 28 | `20261221150000_my_data_export.sql` | "Download my data" on `/account/privacy`: one function, `my_data_export()`, that returns only the caller's own data. Additive; no table or policy changes. Already meets Ebin's decision 21 (22 Dec 2026): the data file leaves out manager review notes and overrides. It does include review_status and entered_by_manager, which are the founder's own data. | `select fn('my_data_export') and has_function_privilege('authenticated', 'public.my_data_export()', 'execute') and not has_function_privilege('anon', 'public.my_data_export()', 'execute');` |
| 29 | `20261221160000_leads_phone.sql` | Optional phone or WhatsApp number on demo and contact enquiries: one nullable column, at most 30 characters. Additive. Apply before deploying the new `lead` function, which writes it. | `select count(*) = 1 from information_schema.columns where table_schema = 'public' and table_name = 'leads' and column_name = 'phone';` |
| 30 | `20261222120000_security_fixes.sql` | Security fixes from the 22 December 2026 review (B1, S8, S9, S10): the profile email can no longer be changed by its owner, accounts are found by their sign-in email, `add_cofounder` is server-only, plan actions touch only their own evidence, and website and proof links must be http or https. **Apply only as part of 3.5 (security fixes rollout).** | `select fn('auth_user_ids') and fn('sync_profile_email') and not has_column_privilege('authenticated', 'public.profiles', 'email', 'UPDATE') and to_regprocedure('public.add_cofounder(uuid,uuid,uuid)') is not null and to_regprocedure('public.add_cofounder(uuid,uuid)') is null;` |

**The RLS test is the proof, not the check queries.** After applying all migrations on production, run `supabase/tests/rls.sql` there (SQL editor, one batch; it rolls back everything it creates). The check queries above only test one detail each. On 22 December 2026 the first run on production showed that #12 had been judged present by a weak check and still had to be applied.

**Known exception on production:** test 66 ("audit rows hold ids and changed column names only") stays `false`. The reason is two audit rows (ids 319 and 346) that the older trigger wrote before migration #16. They are history from the sample cohort, not a fault. Every other row must be `true`.

### 3.4 Extra checks before three migrations

1. **Before #20 (reminders):** no open window may have a due date in the past. Otherwise the next 03:30 UTC run queues an "overdue" reminder for every founder who has not submitted.

   ```sql
   select program_id, type, due_date from public.checkpoint_windows
   where is_open and due_date < current_date;
   ```

   If this returns rows, agree with the program managers first: move the due dates or close those windows before applying #20.
2. **Before #26 (consent purposes):** it drops the old consent insert and update policies, so the old site can no longer record a founder's consent.
   - Apply it only when step 4 and step 5 are ready to run straight after.
   - Keep the gap to minutes, and do it at a quiet time.
   - Check first: `select count(*) from public.consents;`. After applying, the same count must still be there (no consent row is lost).
3. **Before #27 (privacy requests):** apply it **before** deploying the new `lead` function. The new function writes `request_type` on every lead, so without this column every public form fails.
   - Check first that the kind check has its default name: `select conname from pg_constraint where conrelid = 'public.leads'::regclass and contype = 'c';` must list `leads_kind_check`.
   - If the name differs, stop: the migration would fail on purpose.

### 3.5 Security fixes rollout (#30)

When you reach #30, do these steps in order, with no other change in between:
1. Apply migration #30 on production, by the rule in 3.2.
2. Deploy `pave` and `lead` together with it, straight after, both with `--no-verify-jwt` (the commands in section 4). The old `pave` function breaks adding a co-founder and the account lookups against the new database.
3. Run `supabase/tests/rls.sql` on production in the SQL editor, as one batch. It rolls back everything it creates. Expect every row to show `true`, except test 66 (the known exception in 3.3). If any other row is `false`, stop and keep the output.
4. In Supabase Auth settings (Authentication → Sign In / Providers), turn off "Allow new users to sign up" on production. Then test:
   1. Invite a new test address and confirm its first sign-in works.
   2. Request a sign-in link for an address that was never invited and confirm it is refused.

**Rollback:** there are no down migrations.
- A migration that failed in one transaction left nothing behind: fix it and re-run.
- A migration that applied but causes trouble is fixed by a new, reviewed migration. Never edit an applied one.
- To stop all scheduled email at once (read the job ids first):
  ```sql
  select cron.unschedule('pave-dispatch-hourly');
  select cron.unschedule('pave-reminders');
  ```
- Restore from the step 1 backup only as a last resort. It loses everything written since.

## 4. Edge functions

Deploy from the `launch` commit that will be merged, from a trusted machine. Deploy **both** functions, and only after migration #27 and after `RESEND_API_KEY` and an `@getpave.si` `EMAIL_FROM` are set (step 2): the new functions send through Resend by default, so without them no service email goes out.
1. `supabase functions deploy pave --project-ref osgporxbqlmrufqyborv --no-verify-jwt`
2. `supabase functions deploy lead --project-ref osgporxbqlmrufqyborv --no-verify-jwt`

Both carry the new email wording from the shared email formatting:
- every email opens with "Hello <first name>," (or "Hello," when no name is known);
- dates read as "26 Dec 2026".

`lead` also carries the privacy request kind, which needs the #27 columns.

Migration #28 is needed by the site's "Download my data" button (step 5), not by the functions. Apply it before the Hostinger deploy.

Once migration #30 is applied, deploy both functions straight after it (3.5).

What they carry:
- **pave:**
  - invitations: customer admin, manager, founder, co-founder;
  - linking and releasing invites;
  - checkpoint opened and reopened emails;
  - evidence requested;
  - reminders, with the unsubscribe link and the `unsubscribe_reminders` action;
  - the `dispatch` action used by the two cron jobs.

  Emails use "Evaluation" for Evaluation-only programs (`labelFor`, `cp()`); keep that. Email links point to `SITE_URL`, never to the caller's origin.
- **lead:** public forms (demo, sample, footer question, contact, privacy request).
  - Turnstile is checked first, and its action must match the form.
  - Limits: 5 an hour per IP and 3 a day per email.
  - Duplicates within 24 hours are dropped; for privacy requests a duplicate means the same email and the same request type.
  - Staff are notified with reply-to set to the visitor. Only demo and sample requests send the visitor a confirmation.
  - Privacy requests are never added to the CRM, send the requester no email, and are never held back by the daily email cap.

Check: in the dashboard, both functions show the new deploy time. A `GET` to `/functions/v1/lead` answers 405 "Use POST.".

**Rollback:** check out the `main` commit noted in step 1 and deploy the same two functions from it. Do not roll `lead` back below migration #27 while privacy requests are expected. The old function still works with the new column, but it does not accept privacy requests.

## 5. Hostinger

1. **Hostinger build variables:** set these as Hostinger environment variables **before the first build** (names only):
   - `VITE_SUPABASE_URL`: the production project URL
   - `VITE_SUPABASE_PUBLISHABLE_KEY`: the production publishable key
   - `VITE_TURNSTILE_SITE_KEY` (the production widget's site key)
   - `VITE_FUNCTION_REGION` (optional: the production database region)
   - `VITE_GA_MEASUREMENT_ID` (optional: the GA4 measurement ID, `G-…`. With no ID, no analytics code is loaded.) The ID is public, not a secret.

   They are fixed into the build when it runs. A build made before they are set stops with a missing-setting error, and a build made with staging values talks to staging until it is rebuilt. A change needs a new build.

   **Google Analytics settings:** in the GA4 property, before the first build with the ID:
   - turn **off** enhanced measurement (Admin → Data streams → the web stream);
   - keep Google signals **off**;
   - set data retention to **2 months**.
2. Merge the `launch` pull request into `main` (Merstra merges; no direct push to `main`).
3. Wait for Hostinger's deploy from `main` to finish. Check that:
   - the site loads;
   - `/.htaccess` legacy redirects still work (open one old URL);
   - an unknown path shows the PAVE not-found page;
   - `robots.txt` and `sitemap.xml` load;
   - in the browser's network tab (DevTools → Network, then sign in), every Supabase call goes to project `osgporxbqlmrufqyborv` and never to the staging project `fiowxejikdxvwfjgorel`. If any call goes to staging, set the variables and rebuild before going further.

**Rollback:** revert the merge commit on `main` through a pull request and let Hostinger redeploy, or redeploy the `main` commit noted in step 1. Migrations stay; the old site works with them, except for founder consent after #26.

## 6. Smoke tests after deploy

Use test accounts and a test inbox only.
1. **Sign-in:**
   1. Request a link for the test manager; it arrives from `hello@getpave.si` (Resend SMTP, step 2).
   2. The link signs in once; opening it again shows "That link has expired or was already used."
2. **Founder flow:**
   1. Invite the test founder. The invitation arrives from `EMAIL_FROM`, replies go to `hello@getpave.si`, and Show original has no List-Unsubscribe header. The Resend dashboard (Emails) lists it as delivered.
   2. They sign in and see the data notice; Continue records consent.
   3. They answer every question of the Benchmark (Saved appears; the Submit button stays grey and shows "N questions left" until all 50 are answered), attach one evidence link, then submit and see their results.
   4. `/account/privacy` shows the data notice and the "Download my data" button. Research use is set per program, so the page has no switch for it.
   5. On the same page, "Download my data" saves `pave-my-data-<date>.json` holding only the test founder's data.
3. **Manager flow:** on the cohort dashboard:
   1. Open the test startup.
   2. Review the evidence (accept or request more).
   3. Override one score with a reason.
   4. Check that Evaluation-only labels show correctly on an Evaluation-only program.
4. **Privacy request form:**
   1. Send a "download" request from a test address.
   2. The page shows "Thank you. We have your request and will reply by email."
   3. The notification arrives at `PRIVACY_NOTIFY_TO` (or `NOTIFY_TO`) with subject "Privacy request (download): …".
   4. No email goes to the requester, and no Brevo contact is created.
5. **Demo form:**
   1. Send a demo request from a test address.
   2. Staff are notified and the test inbox gets the confirmation.
   3. The page shows the thank-you state.
6. **Reminder test:**
   1. On a test program only, open a window with a due date 3 days ahead.
   2. Wait for the 03:30 UTC run, or check the queue with `select template, status, created_at from public.email_outbox where template = 'reminder' order by created_at desc limit 5;`
   3. Within the hour, the test founder's reminder shows as `sent` and arrives with a working unsubscribe link. Show original has PAVE's own one-click List-Unsubscribe header (pointing at the `pave` function), not a Brevo or Resend one.
   4. Close the test window afterwards.
7. **PDF:** generate a profile for the test startup. It downloads, opens, and shows the framework version. Generate a cohort summary.
8. **Logs:** in the Edge Function logs, check for "configuration error" lines and fix any secret they name.

**Rollback:** a failed smoke test points to one step. Roll back that step only (see its rollback note), then test again.

## 7. Rollback summary

| Step | How to undo |
|---|---|
| 1 Before | Nothing to undo. |
| 2 Secrets | Restore earlier values from the password manager. Never rotate `UNSUBSCRIBE_SECRET` once emails are out. If Resend fails, set `EMAIL_PROVIDER` to `brevo` (no redeploy). |
| 3 Migrations | Forward fix with a new migration. To stop email, unschedule the cron jobs. Restore the backup only as a last resort. |
| 4 Functions | Redeploy `pave` and `lead` from the `main` commit noted in step 1. Keep `lead` new if #27 is applied. |
| 5 Hostinger | Revert the merge on `main` through a pull request, or redeploy the noted commit. |
| 6 Smoke tests | Roll back only the step that failed. |

## 8. Monitors (UptimeRobot), after the smoke tests pass

1. **Site:** HTTPS keyword monitor on `https://getpave.si/` every 5 minutes, alerting when the keyword "PAVE" is missing.
2. **Sign-in page:** HTTPS monitor on `https://getpave.si/sign-in`.
3. **Lead function up:** HTTPS monitor on the production `/functions/v1/lead` URL with `GET`, expecting status 405 (it answers "Use POST."). Any other status means the function is down.
4. **Certificate:** SSL expiry alert for `getpave.si`, 14 days ahead.
5. **Alert contacts:** send to the shared Merstra ops mailbox, not a personal address.
6. **Not covered by UptimeRobot:** the scheduled jobs. For the first week, check them daily, read-only:
   ```sql
   select jobname, status, start_time from cron.job_run_details d join cron.job j using (jobid)
   where start_time > now() - interval '1 day' order by start_time desc;
   ```
   ```sql
   select status, count(*) from public.email_outbox where created_at > now() - interval '1 day' group by status;
   ```
   A growing `failed` or `queued` count means the email secret, the sender or the Vault secrets need attention.
