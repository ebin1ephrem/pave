-- Audit logging gaps (PR8) and the admin access log (PR7).
--
-- From here on the audit log holds ids, action names, changed column names and timestamps only:
-- no copied values, no free text, no email addresses, no answer text. Rows written before this
-- migration keep their old shape; the admin screen never shows any row's raw values.

-- ---------------------------------------------------------------------------
-- 1. The audit trigger: ids and changed column names only
-- ---------------------------------------------------------------------------

-- The id-shaped values of a row (the row's own id and the ids it points to), as {"column": "id"}.
create function public.audit_ids(_row jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(f.key, f.value), '{}'::jsonb)
  from jsonb_each(_row) f
  where jsonb_typeof(f.value) = 'string'
    and (f.value #>> '{}') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
$$;

-- Same tenant lookup and row id as before. old_row is no longer written; new_row holds
-- {"ids": {...}, "columns": [...]} where columns lists what an UPDATE changed.
create or replace function public.write_audit_log() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  _row jsonb := to_jsonb(coalesce(new, old));
  _tenant uuid;
  _checkpoint uuid;
  _columns jsonb;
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
  elsif tg_table_name in ('platform_admins', 'consents') then
    _tenant := null; -- not tied to one organisation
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

  if tg_op = 'UPDATE' then
    select coalesce(jsonb_agg(n.key order by n.key), '[]'::jsonb) into _columns
    from jsonb_each(to_jsonb(new)) n
    where n.value is distinct from (to_jsonb(old) -> n.key);
  end if;

  insert into public.audit_log (actor, action, table_name, row_id, tenant_id, old_row, new_row)
  values (
    (select auth.uid()), tg_op, tg_table_name,
    coalesce(_row ->> 'id', _row ->> 'user_id', _row ->> 'program_id'),
    _tenant,
    null,
    jsonb_strip_nulls(jsonb_build_object('ids', public.audit_ids(_row), 'columns', _columns))
  );
  return coalesce(new, old);
end $$;

-- Merstra admin grants and removals; consent removals (giving and changing consent were already recorded).
create trigger platform_admins_audit after insert or update or delete on public.platform_admins
  for each row execute function public.write_audit_log();
create trigger consents_audit_delete after delete on public.consents
  for each row execute function public.write_audit_log();

-- ---------------------------------------------------------------------------
-- 2. Named events: invites, exports, startup deletion
-- ---------------------------------------------------------------------------

-- One event row. Internal: called by the functions below and, through record_audit_event, by the
-- pave server function. _ids may only hold ids.
create function public.audit_event(_actor uuid, _action text, _table text, _row text, _tenant uuid, _ids jsonb default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if _action is null or _action !~ '^[a-z][a-z_]{2,48}$' or _table is null or _table !~ '^[a-z][a-z_]{1,48}$' then
    raise exception 'Not an audit action.' using errcode = '22023';
  end if;
  if _row is not null and _row !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'An audit row id must be an id.' using errcode = '22023';
  end if;
  insert into public.audit_log (actor, action, table_name, row_id, tenant_id, old_row, new_row)
  values (_actor, _action, _table, _row, _tenant, null,
          case when _ids is null then null else jsonb_build_object('ids', public.audit_ids(_ids)) end);
end $$;
revoke execute on function public.audit_event(uuid, text, text, text, uuid, jsonb) from public, anon, authenticated, service_role;

-- For the pave server function (service role only), which acts for a signed-in caller:
-- invitations sent, held, skipped or failed, recorded against the invited person's user id.
create function public.record_audit_event(_actor uuid, _action text, _table text, _row uuid, _tenant uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if _action !~ '^invite_(founder|manager|customer_admin)_(sent|held|skipped|failed|queued)$' then
    raise exception 'Not an invitation event.' using errcode = '22023';
  end if;
  perform public.audit_event(_actor, _action, _table, _row::text, _tenant);
end $$;
revoke execute on function public.record_audit_event(uuid, text, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.record_audit_event(uuid, text, text, uuid, uuid) to service_role;

-- Downloads built in the browser (CSV files) or served from storage (stored PDFs). The app calls
-- this just before each download. It is self-reported: the caller could already read the data.
--   cohort_csv, delta_csv, gaps_csv: _id is a program the caller manages
--   report_download: _id is a stored report the caller can read
create function public.log_export(_kind text, _id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  _tenant uuid;
  _program uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if _kind in ('cohort_csv', 'delta_csv', 'gaps_csv') then
    if not (coalesce(public.is_merstra_admin(), false) or coalesce(public.manages_program(_id), false)) then
      raise exception 'You do not manage this program.' using errcode = '42501';
    end if;
    select p.tenant_id into _tenant from public.programs p where p.id = _id;
    if _tenant is null then raise exception 'That program does not exist.' using errcode = 'P0002'; end if;
    perform public.audit_event((select auth.uid()), 'export_' || _kind, 'programs', _id::text, _tenant);
  elsif _kind = 'report_download' then
    select r.program_id into _program from public.reports r
    where r.id = _id
      and (public.is_merstra_admin() or public.manages_program(r.program_id)
           or (r.enrollment_id is not null and public.is_enrollment_founder(r.enrollment_id)));
    if _program is null then raise exception 'You cannot read this report.' using errcode = '42501'; end if;
    select p.tenant_id into _tenant from public.programs p where p.id = _program;
    perform public.audit_event((select auth.uid()), 'report_download', 'reports', _id::text, _tenant,
                               jsonb_build_object('program_id', _program));
  else
    raise exception 'Unknown export.' using errcode = '22023';
  end if;
end $$;
revoke execute on function public.log_export(text, uuid) from public, anon;
grant execute on function public.log_export(text, uuid) to authenticated;

-- export_startup: same name, signature, access check and output; now records the export.
-- No longer "stable", because it writes the event row.
create or replace function public.export_startup(_startup uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not (public.is_merstra_admin() or public.manages_startup(_startup) or public.is_startup_member(_startup)) then
    raise exception 'Not allowed';
  end if;
  perform public.audit_event((select auth.uid()), 'export_startup', 'startups', _startup::text,
                             (select s.tenant_id from public.startups s where s.id = _startup));
  return (
    select jsonb_build_object(
      'exported_at', now(),
      'startup', to_jsonb(s),
      'members', (select coalesce(jsonb_agg(jsonb_build_object('name', p.full_name, 'email', p.email)), '[]')
                  from public.startup_members sm join public.profiles p on p.id = sm.user_id where sm.startup_id = s.id),
      'enrollments', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'program', pr.name, 'status', e.status,
          'checkpoints', (
            select coalesce(jsonb_agg(jsonb_build_object(
              'type', c.type, 'status', c.status, 'submitted_at', c.submitted_at, 'framework_version', c.framework_version,
              'responses', (select coalesce(jsonb_agg(to_jsonb(r) - 'id' - 'checkpoint_id'), '[]') from public.responses r where r.checkpoint_id = c.id),
              'evidence', (select coalesce(jsonb_agg(to_jsonb(v) - 'checkpoint_id'), '[]') from public.evidence v where v.checkpoint_id = c.id),
              'scores', (select coalesce(jsonb_agg(to_jsonb(sc) - 'checkpoint_id'), '[]') from public.scores sc where sc.checkpoint_id = c.id),
              'overrides', (select coalesce(jsonb_agg(to_jsonb(o) - 'checkpoint_id'), '[]') from public.overrides o where o.checkpoint_id = c.id)
            ) order by c.type), '[]')
            from public.checkpoints c where c.enrollment_id = e.id)
        )), '[]')
        from public.enrollments e join public.programs pr on pr.id = e.program_id where e.startup_id = s.id)
    )
    from public.startups s where s.id = _startup
  );
end $$;

-- delete_startup: same name, signature and access check; records one delete_startup event first.
-- The rows removed with it are still recorded one by one by the trigger.
create or replace function public.delete_startup(_startup uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare _tenant uuid;
begin
  select tenant_id into _tenant from public.startups where id = _startup;
  if _tenant is null or not (public.is_merstra_admin() or public.is_tenant_admin(_tenant)) then
    raise exception 'Not allowed';
  end if;
  perform public.audit_event((select auth.uid()), 'delete_startup', 'startups', _startup::text, _tenant);
  delete from public.startups where id = _startup;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Admin access log (PR7)
-- ---------------------------------------------------------------------------

-- Why a Merstra admin opened one startup's data. No foreign keys, so the record outlives the
-- startup and the admin account. Append-only: nobody can change or remove a row.
create table public.admin_access_log (
  id bigint generated always as identity primary key,
  admin_user_id uuid not null,
  startup_id uuid not null,
  tenant_id uuid not null,
  reason_code text not null
    check (reason_code in ('support_request', 'security_check', 'data_quality', 'research_review', 'other')),
  note text check (note is null or (char_length(note) between 1 and 140)),
  created_at timestamptz not null default now(),
  check (reason_code <> 'other' or note is not null)
);
create index admin_access_log_created_idx on public.admin_access_log (created_at desc);
create index admin_access_log_startup_idx on public.admin_access_log (startup_id, created_at desc);

alter table public.admin_access_log enable row level security;
create policy admin_access_log_select on public.admin_access_log for select to authenticated
  using (public.is_merstra_admin());
revoke all on public.admin_access_log from anon, authenticated, service_role;
grant select on public.admin_access_log to authenticated;

create function public.admin_access_log_append_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'The admin access log cannot be changed or deleted.' using errcode = '42501';
end $$;
create trigger admin_access_log_no_update before update or delete on public.admin_access_log
  for each row execute function public.admin_access_log_append_only();
create trigger admin_access_log_no_truncate before truncate on public.admin_access_log
  for each statement execute function public.admin_access_log_append_only();
revoke execute on function public.admin_access_log_append_only() from public, anon, authenticated;

-- The only way in: a Merstra admin records why they are opening a startup's data.
create function public.open_startup_as_admin(_startup uuid, _reason_code text, _note text default null)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  _tenant uuid;
  _clean text := nullif(btrim(coalesce(_note, '')), '');
  _id bigint;
begin
  if not coalesce(public.is_merstra_admin(), false) then
    raise exception 'Only Merstra admins record access here.' using errcode = '42501';
  end if;
  if _reason_code is null or _reason_code not in ('support_request', 'security_check', 'data_quality', 'research_review', 'other') then
    raise exception 'Choose a reason.' using errcode = '22023';
  end if;
  if _reason_code = 'other' and _clean is null then
    raise exception 'Add a short note for "Other".' using errcode = '22023';
  end if;
  if char_length(_clean) > 140 then
    raise exception 'Keep the note to 140 characters.' using errcode = '22023';
  end if;
  select s.tenant_id into _tenant from public.startups s where s.id = _startup;
  if _tenant is null then
    raise exception 'That startup does not exist.' using errcode = 'P0002';
  end if;
  insert into public.admin_access_log (admin_user_id, startup_id, tenant_id, reason_code, note)
  values ((select auth.uid()), _startup, _tenant, _reason_code, _clean)
  returning id into _id;
  return _id;
end $$;
revoke execute on function public.open_startup_as_admin(uuid, text, text) from public, anon;
grant execute on function public.open_startup_as_admin(uuid, text, text) to authenticated;
