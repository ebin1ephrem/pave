-- Reminders at 7 days before the due date, 3 days before, and once when overdue.
-- Replaces queue_due_reminders (last defined in 20261217120000_checkpoint_setup). The daily
-- pave-reminders job (20261211120000_dispatch_secret_job) is unchanged: it calls this function
-- at 03:30 UTC and then asks the email function to send what is queued.
--
-- For each open, switched-on checkpoint window with a due date, every founder of a startup that has
-- not submitted that checkpoint gets at most one reminder of each kind. The kind follows from the
-- days left on the day the job runs (current_date, UTC):
--   due_in_7  4 to 7 days left (so it is skipped when the window opens with 3 days or fewer left)
--   due_in_3  0 to 3 days left (the due date itself included)
--   overdue   the due date has passed (sent once, however long the window then stays open)
-- Windows with no due date get nothing.
--
-- Duplicates: each reminder is a row in public.email_outbox with a unique dedupe_key, and the insert
-- skips keys that already exist (on conflict do nothing). The key names the kind, the founder's
-- checkpoint, the founder and the due date. Outbox rows are never deleted, so a key once written
-- blocks that reminder for good, whatever its delivery status (sent, skipped or failed).
-- The due_in_3 key keeps the earlier format ('reminder:<checkpoint>:<founder>:<due date>'), so a
-- 3-day reminder already queued by the earlier function is not sent again.
-- A changed due date is a new deadline: its reminders can be sent again for the new date.
--
-- Reserved test addresses are still queued and then marked skipped by the email function, as before.

create or replace function public.queue_due_reminders() returns integer
language plpgsql security definer set search_path = '' as $$
declare _n integer;
begin
  insert into public.email_outbox (tenant_id, to_email, template, payload, dedupe_key)
  select d.tenant_id, d.email, 'reminder',
         jsonb_build_object('startup', d.startup, 'program', d.program, 'checkpoint', d.type, 'due_date', d.due_date,
                            'label', d.label, 'kind', d.kind),
         case when d.kind = 'due_in_3' then 'reminder:' || d.checkpoint_id || ':' || d.founder_id || ':' || d.due_date
              else 'reminder:' || d.kind || ':' || d.checkpoint_id || ':' || d.founder_id || ':' || d.due_date end
  from (
    select e.tenant_id, p.email, p.id as founder_id, s.name as startup, pr.name as program,
           c.id as checkpoint_id, c.type, w.due_date,
           case when pr.checkpoint_setup = 'evaluation' and c.type = 'benchmark' then 'Evaluation' end as label,
           case when w.due_date < current_date then 'overdue'
                when w.due_date <= current_date + 3 then 'due_in_3'
                else 'due_in_7' end as kind
    from public.checkpoint_windows w
    join public.programs pr on pr.id = w.program_id
    join public.enrollments e on e.program_id = w.program_id and e.status = 'active'
    join public.checkpoints c on c.enrollment_id = e.id and c.type = w.type and c.status in ('not_started', 'in_progress')
    join public.startups s on s.id = e.startup_id
    join public.startup_members sm on sm.startup_id = s.id
    join public.profiles p on p.id = sm.user_id
    where w.is_open and public.checkpoint_type_enabled(pr.checkpoint_setup, w.type)
      and w.due_date is not null and w.due_date <= current_date + 7
      and p.email is not null
  ) d
  on conflict (dedupe_key) do nothing;
  get diagnostics _n = row_count;
  return _n;
end $$;

revoke execute on function public.queue_due_reminders() from public, anon, authenticated;
grant execute on function public.queue_due_reminders() to service_role;
