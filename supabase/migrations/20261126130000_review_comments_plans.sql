-- Prompt 6A: evidence review and resubmission, comment threads per dimension, 90-day plans.
-- The plan shape is ported from the legacy app (success statement; milestones with outcome,
-- dimension, proof, owner, deadline) and extended with completion and proof.

-- Comments ---------------------------------------------------------------------------------
create table public.comments (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.enrollments (id) on delete cascade,
  dimension public.dimension_code not null,
  checkpoint_type public.checkpoint_type,
  author uuid not null references auth.users (id) on delete cascade default auth.uid(),
  author_name text not null default '',
  author_role text not null default 'founder' check (author_role in ('founder', 'manager')),
  body text not null check (length(trim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index comments_thread_idx on public.comments (enrollment_id, dimension, created_at);

-- Name and role are stamped by the database, never taken from the client.
create function public.stamp_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.author := (select auth.uid());
  new.author_name := coalesce((select nullif(full_name, '') from public.profiles where id = new.author),
                              (select email from public.profiles where id = new.author), '');
  new.author_role := case when public.manages_enrollment(new.enrollment_id) then 'manager' else 'founder' end;
  new.created_at := now();
  return new;
end $$;
create trigger comments_stamp before insert on public.comments for each row execute function public.stamp_comment();

alter table public.comments enable row level security;
create policy comments_select on public.comments for select to authenticated
  using (public.can_read_enrollment(enrollment_id));
create policy comments_insert on public.comments for insert to authenticated
  with check (public.is_enrollment_founder(enrollment_id) or public.manages_enrollment(enrollment_id));
revoke update, delete on public.comments from authenticated;

-- 90-day plans -------------------------------------------------------------------------------
create table public.plans (
  id uuid primary key default gen_random_uuid(),
  checkpoint_id uuid not null unique references public.checkpoints (id) on delete cascade,
  success_statement text not null default '',
  target_date date,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.plan_actions (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id) on delete cascade,
  dimension public.dimension_code not null,
  action text not null check (length(trim(action)) > 0),
  proof text not null check (length(trim(proof)) > 0),
  owner text not null check (length(trim(owner)) > 0),
  evidence_type text,
  question_id text,
  due_date date,
  position integer not null default 0,
  status text not null default 'open' check (status in ('open', 'done')),
  done_at timestamptz,
  done_by uuid references auth.users (id) on delete set null,
  proof_url text,
  proof_storage_path text,
  proof_file_name text,
  evidence_id uuid references public.evidence (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index plan_actions_plan_idx on public.plan_actions (plan_id, position);

create function public.plan_enrollment(_plan uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select public.checkpoint_enrollment(checkpoint_id) from public.plans where id = _plan;
$$;

alter table public.plans enable row level security;
alter table public.plan_actions enable row level security;
create policy plans_select on public.plans for select to authenticated
  using (public.can_read_enrollment(public.checkpoint_enrollment(checkpoint_id)));
create policy plans_write on public.plans for all to authenticated
  using (public.manages_enrollment(public.checkpoint_enrollment(checkpoint_id)))
  with check (public.manages_enrollment(public.checkpoint_enrollment(checkpoint_id)));
create policy plan_actions_select on public.plan_actions for select to authenticated
  using (public.can_read_enrollment(public.plan_enrollment(plan_id)));
create policy plan_actions_write on public.plan_actions for all to authenticated
  using (public.manages_enrollment(public.plan_enrollment(plan_id)))
  with check (public.manages_enrollment(public.plan_enrollment(plan_id)));

create trigger plans_set_updated_at before update on public.plans for each row execute function public.set_updated_at();
create trigger plan_actions_set_updated_at before update on public.plan_actions for each row execute function public.set_updated_at();

-- Founders cannot edit plans. They complete or reopen actions only through this function, which
-- also files the proof as evidence on the next checkpoint so it counts there.
create function public.complete_plan_action(
  _action uuid, _done boolean, _url text default null, _storage_path text default null, _file_name text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  a public.plan_actions;
  src public.checkpoints;
  enrollment uuid;
  next_cp uuid;
  next_type public.checkpoint_type;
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
    -- Undo: remove the evidence it created, if the checkpoint that holds it is still open.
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

  next_type := case src.type when 'benchmark' then 'midline'::public.checkpoint_type
                             when 'midline' then 'endline'::public.checkpoint_type end;
  select id into next_cp from public.checkpoints
  where enrollment_id = enrollment and type = next_type and status in ('not_started', 'in_progress');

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

-- Evidence resubmission --------------------------------------------------------------------------
-- After a manager marks proof weak or rejected, the founder may add replacement proof for that
-- question even though the checkpoint is submitted. Answers stay locked.
create function public.founder_can_resubmit(_checkpoint uuid, _question text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.checkpoint_is_submitted(_checkpoint)
     and public.is_enrollment_founder(public.checkpoint_enrollment(_checkpoint))
     and exists (select 1 from public.evidence e
                 where e.checkpoint_id = _checkpoint and e.question_id = _question and e.review_status in ('weak', 'rejected'));
$$;

-- Founders may upload files while they can edit, while they can resubmit, or to file plan proof.
create function public.founder_can_upload(_checkpoint uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_enrollment_founder(public.checkpoint_enrollment(_checkpoint))
     and (
       public.founder_can_edit(_checkpoint)
       or (public.checkpoint_is_submitted(_checkpoint)
           and exists (select 1 from public.evidence e where e.checkpoint_id = _checkpoint and e.review_status in ('weak', 'rejected')))
       or exists (select 1 from public.plan_actions a join public.plans p on p.id = a.plan_id
                  where a.status = 'open' and public.checkpoint_enrollment(p.checkpoint_id) = public.checkpoint_enrollment(_checkpoint))
     );
$$;

drop policy evidence_insert on public.evidence;
create policy evidence_insert on public.evidence for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and review_status = 'pending' and review_note is null and reviewed_by is null and reviewed_at is null
    and (public.founder_can_edit(checkpoint_id)
         or (question_id is not null and public.founder_can_resubmit(checkpoint_id, question_id))
         or public.manages_enrollment(public.checkpoint_enrollment(checkpoint_id)))
    and (kind = 'link'
         or public.evidence_path_enrollment(storage_path) = public.checkpoint_enrollment(checkpoint_id))
  );

drop policy evidence_files_insert on storage.objects;
create policy evidence_files_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'evidence'
    and (public.manages_enrollment(public.evidence_path_enrollment(name))
         or (public.evidence_path_enrollment(name) is not null
             and public.founder_can_upload(split_part(name, '/', 3)::uuid)))
  );

-- Reviewing a piece of evidence needs a note when it is weak or rejected, so the founder knows why.
create function public.check_review_note() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.review_status in ('weak', 'rejected') and coalesce(length(trim(new.review_note)), 0) < 5 then
    raise exception 'Add a short note saying why the evidence is weak or rejected';
  end if;
  return new;
end $$;
create trigger evidence_check_review_note before update on public.evidence
  for each row when (new.review_status is distinct from old.review_status or new.review_note is distinct from old.review_note)
  execute function public.check_review_note();

-- Audit and privileges ---------------------------------------------------------------------------
create trigger comments_audit after insert on public.comments for each row execute function public.write_audit_log();
create trigger plans_audit after insert or update or delete on public.plans for each row execute function public.write_audit_log();
create trigger plan_actions_audit after insert or update or delete on public.plan_actions for each row execute function public.write_audit_log();

-- The audit trigger finds the tenant through checkpoint_id or enrollment_id; plan actions go through their plan.
create or replace function public.write_audit_log() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  _row jsonb := to_jsonb(coalesce(new, old));
  _tenant uuid;
  _checkpoint uuid;
begin
  if tg_table_name = 'tenants' then
    _tenant := (_row ->> 'id')::uuid;
  elsif _row ? 'tenant_id' then
    _tenant := (_row ->> 'tenant_id')::uuid;
  elsif _row ? 'program_id' then
    select p.tenant_id into _tenant from public.programs p where p.id = (_row ->> 'program_id')::uuid;
  elsif _row ? 'enrollment_id' and tg_table_name <> 'checkpoints' then
    select e.tenant_id into _tenant from public.enrollments e where e.id = (_row ->> 'enrollment_id')::uuid;
  elsif tg_table_name = 'startup_members' then
    select s.tenant_id into _tenant from public.startups s where s.id = (_row ->> 'startup_id')::uuid;
  elsif tg_table_name = 'plan_actions' then
    select e.tenant_id into _tenant from public.plans p join public.checkpoints c on c.id = p.checkpoint_id
      join public.enrollments e on e.id = c.enrollment_id where p.id = (_row ->> 'plan_id')::uuid;
  else
    _checkpoint := case when tg_table_name = 'checkpoints' then (_row ->> 'id')::uuid
                        else (_row ->> 'checkpoint_id')::uuid end;
    select e.tenant_id into _tenant
    from public.checkpoints c join public.enrollments e on e.id = c.enrollment_id
    where c.id = _checkpoint;
    if _tenant is null and tg_table_name = 'checkpoints' then
      select e.tenant_id into _tenant from public.enrollments e where e.id = (_row ->> 'enrollment_id')::uuid;
    end if;
  end if;

  insert into public.audit_log (actor, action, table_name, row_id, tenant_id, old_row, new_row)
  values (
    (select auth.uid()), tg_op, tg_table_name,
    coalesce(_row ->> 'id', _row ->> 'user_id', _row ->> 'program_id'),
    _tenant,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end $$;

revoke all on public.comments, public.plans, public.plan_actions from anon;
revoke execute on function public.stamp_comment(), public.check_review_note() from public, anon, authenticated;
revoke execute on function public.plan_enrollment(uuid), public.complete_plan_action(uuid, boolean, text, text, text),
  public.founder_can_resubmit(uuid, text), public.founder_can_upload(uuid) from public, anon;
grant execute on function public.plan_enrollment(uuid), public.complete_plan_action(uuid, boolean, text, text, text),
  public.founder_can_resubmit(uuid, text), public.founder_can_upload(uuid) to authenticated, service_role;
