-- The daily reminder job now proves itself to the email function with a shared secret
-- (header x-dispatch-secret). It replaces the job of the same name; there is only ever one.
--
-- The job reads two Supabase Vault secrets. Neither value is in this file or in git. Create them
-- once per project in the SQL editor, by hand, before the next 03:30 UTC run:
--   select vault.create_secret('<project URL, e.g. https://<ref>.supabase.co>', 'pave_project_url');
--   select vault.create_secret('<same value as the function secret DISPATCH_SECRET>', 'pave_dispatch_secret');
-- If either is missing, the URL or the header is null, the call fails and nothing is sent.

select cron.unschedule(jobid) from cron.job where jobname = 'pave-reminders';

select cron.schedule('pave-reminders', '30 3 * * *', $job$
  select public.queue_due_reminders();
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'pave_project_url') || '/functions/v1/pave',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-dispatch-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'pave_dispatch_secret')),
    body := '{"action":"dispatch"}'::jsonb);
$job$);
