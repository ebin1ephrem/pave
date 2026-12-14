-- Per-program checkpoint setup. Benchmark is always on.
--   evaluation         Benchmark only, shown as "Evaluation" (a one-off assessment)
--   benchmark_endline  Benchmark and Endline
--   full               Benchmark, Midline and Endline (default)
-- Switching a checkpoint off hides it: rows, answers and evidence are kept, windows are closed and
-- cannot be reopened, and nothing can be written to it. Switching it back on shows it again.

alter table public.programs
  add column checkpoint_setup text not null default 'full'
  check (checkpoint_setup in ('evaluation', 'benchmark_endline', 'full'));

create function public.checkpoint_type_enabled(_setup text, _type public.checkpoint_type) returns boolean
language sql immutable set search_path = '' as $$
  select _type = 'benchmark'
      or (_type = 'endline' and _setup in ('benchmark_endline', 'full'))
      or (_type = 'midline' and _setup = 'full');
$$;

create function public.checkpoint_enabled(_checkpoint uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select public.checkpoint_type_enabled(p.checkpoint_setup, c.type)
    from public.checkpoints c
    join public.enrollments e on e.id = c.enrollment_id
    join public.programs p on p.id = e.program_id
    where c.id = _checkpoint), false);
$$;

-- An open window also requires the checkpoint to be switched on.
create or replace function public.window_is_open(_checkpoint uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.checkpoints c
    join public.enrollments e on e.id = c.enrollment_id
    join public.programs p on p.id = e.program_id
    join public.checkpoint_windows w on w.program_id = e.program_id and w.type = c.type
    where c.id = _checkpoint and w.is_open and public.checkpoint_type_enabled(p.checkpoint_setup, c.type)
  );
$$;

create or replace function public.manager_can_edit(_checkpoint uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.checkpoint_is_editable(_checkpoint)
     and public.checkpoint_enabled(_checkpoint)
     and public.manages_enrollment(public.checkpoint_enrollment(_checkpoint));
$$;

-- A switched-off checkpoint's window cannot be opened.
create function public.guard_checkpoint_window() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.is_open and not public.checkpoint_type_enabled(
       (select checkpoint_setup from public.programs where id = new.program_id), new.type) then
    raise exception 'This checkpoint is switched off for the program.';
  end if;
  return new;
end $$;
create trigger checkpoint_windows_guard before insert or update on public.checkpoint_windows
  for each row execute function public.guard_checkpoint_window();

-- Managers of the program (and tenant admins) change the setup through set_checkpoint_setup only,
-- so the windows of switched-off checkpoints are closed in the same step.
-- Tenant admins update programs directly; keep checkpoint_setup changes going through the function.
create function public.guard_checkpoint_setup() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.checkpoint_setup is distinct from old.checkpoint_setup and current_setting('pave.setup_change', true) is distinct from 'on' then
    raise exception 'Change the checkpoint setup with set_checkpoint_setup.';
  end if;
  return new;
end $$;
create or replace function public.set_checkpoint_setup(_program uuid, _setup text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.manages_program(_program) then raise exception 'Not allowed'; end if;
  if _setup not in ('evaluation', 'benchmark_endline', 'full') then raise exception 'Unknown checkpoint setup'; end if;
  perform set_config('pave.setup_change', 'on', true);
  update public.programs set checkpoint_setup = _setup where id = _program;
  perform set_config('pave.setup_change', 'off', true);
  update public.checkpoint_windows set is_open = false
  where program_id = _program and is_open and not public.checkpoint_type_enabled(_setup, type);
end $$;
create trigger programs_checkpoint_setup_guard before update on public.programs
  for each row execute function public.guard_checkpoint_setup();

-- Plan proof counts towards the next switched-on checkpoint (Benchmark -> Endline when Midline is off).
create or replace function public.next_enabled_checkpoint(_checkpoint uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select n.id
  from public.checkpoints c
  join public.enrollments e on e.id = c.enrollment_id
  join public.programs p on p.id = e.program_id
  join public.checkpoints n on n.enrollment_id = c.enrollment_id
  where c.id = _checkpoint
    and public.checkpoint_type_enabled(p.checkpoint_setup, n.type)
    and (case n.type when 'benchmark' then 0 when 'midline' then 1 else 2 end)
        > (case c.type when 'benchmark' then 0 when 'midline' then 1 else 2 end)
    and n.status in ('not_started', 'in_progress')
  order by case n.type when 'benchmark' then 0 when 'midline' then 1 else 2 end
  limit 1;
$$;

create or replace function public.complete_plan_action(
  _action uuid, _done boolean, _url text default null, _storage_path text default null, _file_name text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  a public.plan_actions;
  src public.checkpoints;
  enrollment uuid;
  next_cp uuid;
  new_evidence uuid;
begin
  select * into a from public.plan_actions where id = _action;
  if a.id is null then raise exception 'Not found'; end if;
  select c.* into src from public.checkpoints c join public.plans p on p.checkpoint_id = c.id where p.id = a.plan_id;
  enrollment := src.enrollment_id;
  if not (public.is_enrollment_founder(enrollment) or public.manages_enrollment(enrollment)) then
    raise exception 'Not allowed';
  end if;

  if not _done then
    if a.evidence_id is not null and public.checkpoint_is_editable((select checkpoint_id from public.evidence where id = a.evidence_id)) then
      delete from public.evidence where id = a.evidence_id;
    end if;
    update public.plan_actions
    set status = 'open', done_at = null, done_by = null, proof_url = null, proof_storage_path = null, proof_file_name = null, evidence_id = null
    where id = _action;
    return;
  end if;

  if (_url is null) = (_storage_path is null) then raise exception 'Give either a link or a file as proof'; end if;
  if _url is not null and _url !~* '^https?://' then raise exception 'The link must start with https://'; end if;
  if _storage_path is not null and public.evidence_path_enrollment(_storage_path) is distinct from enrollment then
    raise exception 'That file does not belong to this startup';
  end if;

  next_cp := public.next_enabled_checkpoint(src.id);

  if next_cp is not null and a.evidence_type is not null and a.evidence_id is null then
    insert into public.evidence (checkpoint_id, kind, url, storage_path, file_name, evidence_type, dimension, question_id, uploaded_by)
    values (next_cp, case when _url is null then 'file'::public.evidence_kind else 'link'::public.evidence_kind end,
            _url, _storage_path, _file_name, a.evidence_type, a.dimension, a.question_id, (select auth.uid()))
    returning id into new_evidence;
  end if;

  update public.plan_actions
  set status = 'done', done_at = now(), done_by = (select auth.uid()),
      proof_url = _url, proof_storage_path = _storage_path, proof_file_name = _file_name,
      evidence_id = coalesce(new_evidence, a.evidence_id)
  where id = _action;
end $$;

revoke execute on function public.checkpoint_enabled(uuid), public.set_checkpoint_setup(uuid, text),
  public.next_enabled_checkpoint(uuid) from public, anon;
grant execute on function public.checkpoint_enabled(uuid), public.set_checkpoint_setup(uuid, text),
  public.next_enabled_checkpoint(uuid) to authenticated, service_role;
revoke execute on function public.guard_checkpoint_window(), public.guard_checkpoint_setup() from public, anon, authenticated;

-- Reminders: only switched-on checkpoints, and name a Benchmark-only checkpoint "Evaluation".
create or replace function public.queue_due_reminders() returns integer
language plpgsql security definer set search_path = '' as $$
declare _n integer;
begin
  insert into public.email_outbox (tenant_id, to_email, template, payload, dedupe_key)
  select e.tenant_id, p.email, 'reminder',
         jsonb_build_object('startup', s.name, 'program', pr.name, 'checkpoint', c.type, 'due_date', w.due_date,
                            'label', case when pr.checkpoint_setup = 'evaluation' and c.type = 'benchmark' then 'Evaluation' end),
         'reminder:' || c.id || ':' || p.id || ':' || w.due_date
  from public.checkpoint_windows w
  join public.programs pr on pr.id = w.program_id
  join public.enrollments e on e.program_id = w.program_id and e.status = 'active'
  join public.checkpoints c on c.enrollment_id = e.id and c.type = w.type and c.status in ('not_started', 'in_progress')
  join public.startups s on s.id = e.startup_id
  join public.startup_members sm on sm.startup_id = s.id
  join public.profiles p on p.id = sm.user_id
  where w.is_open and public.checkpoint_type_enabled(pr.checkpoint_setup, w.type)
    and w.due_date between current_date and current_date + 3 and p.email is not null
  on conflict (dedupe_key) do nothing;
  get diagnostics _n = row_count;
  return _n;
end $$;
revoke execute on function public.queue_due_reminders() from public, anon, authenticated;

-- No replacement proof on a switched-off checkpoint.
create or replace function public.founder_can_resubmit(_checkpoint uuid, _question text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.checkpoint_is_submitted(_checkpoint)
     and public.checkpoint_enabled(_checkpoint)
     and public.is_enrollment_founder(public.checkpoint_enrollment(_checkpoint))
     and exists (select 1 from public.evidence e
                 where e.checkpoint_id = _checkpoint and e.question_id = _question and e.review_status in ('weak', 'rejected'));
$$;
