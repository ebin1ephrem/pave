-- A second job that only sends what is already queued, at minute 0 of every hour.
-- The send step takes the 50 oldest queued emails per call, so a backlog (more than 50 reminders
-- in one day, or rows left queued when a request stopped part-way) now clears within the hour
-- instead of waiting for the next daily run. It queues nothing: reminders are still queued only by
-- the daily pave-reminders job (03:30 UTC, 09:00 IST), which is unchanged. Sending only rows that
-- are already queued cannot create or repeat an email.
--
-- It uses the same two Supabase Vault secrets as pave-reminders (20261211120000_dispatch_secret_job):
-- pave_project_url and pave_dispatch_secret. Neither value is in this file or in git. If either is
-- missing, the URL or the header is null, the call fails and nothing is sent.
--
-- Safe to re-run: any job of the same name is removed first; there is only ever one.

select cron.unschedule(jobid) from cron.job where jobname = 'pave-dispatch-hourly';

select cron.schedule('pave-dispatch-hourly', '0 * * * *', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'pave_project_url') || '/functions/v1/pave',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-dispatch-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'pave_dispatch_secret')),
    body := '{"action":"dispatch"}'::jsonb);
$job$);
