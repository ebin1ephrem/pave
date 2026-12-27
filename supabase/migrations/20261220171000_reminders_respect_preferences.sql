-- Reminders respect the founder's email preference (20261220170000_email_preferences.sql).
-- Replaces queue_due_reminders (last defined in 20261220120000_reminders_7_3_overdue). The only
-- change is one condition: a founder whose reminders preference is false gets no reminder row.
-- Everything else is exactly as before: the 7-day, 3-day and overdue kinds, the dedupe keys, one
-- reminder of each kind per founder, the payload, the security attributes and the grants.
-- Turning reminders back on restores them from the next run; a reminder skipped while they were
-- off was never queued, so its dedupe key is still free and it can be queued if still due.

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
      -- A founder who turned reminder emails off gets none (public.email_preferences).
      and not exists (select 1 from public.email_preferences ep where ep.user_id = p.id and ep.reminders = false)
  ) d
  on conflict (dedupe_key) do nothing;
  get diagnostics _n = row_count;
  return _n;
end $$;

revoke execute on function public.queue_due_reminders() from public, anon, authenticated;
grant execute on function public.queue_due_reminders() to service_role;
