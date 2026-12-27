-- Bulk startup upload for program managers. Additive only: one new column, one more allowed
-- email status, and two functions. No existing policy changes.

-- 1. The year a startup was founded, from the upload file.
alter table public.startups add column founded_year smallint
  check (founded_year between 1900 and 2100);

-- 2. Held invitations: queued by an import with "Hold invites" on and sent only when a manager
-- releases them. The daily job sends 'queued' rows only, so a held row never goes out by itself.
alter table public.email_outbox drop constraint email_outbox_status_check;
alter table public.email_outbox add constraint email_outbox_status_check
  check (status in ('queued', 'held', 'sent', 'skipped', 'failed'));

-- 3. Creates the startups of one upload and enrolls each in the program, in one transaction:
-- if any row is refused, none is created. Founders are linked afterwards by the pave function,
-- because that needs to create accounts. Returns the new startup for each file line.
create function public.import_startups(_program uuid, _rows jsonb)
returns table (row_line integer, new_startup_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  _tenant uuid;
  _r jsonb;
  _id uuid;
  _name text;
begin
  if not (coalesce(public.is_merstra_admin(), false) or coalesce(public.manages_program(_program), false)) then
    raise exception 'You do not manage this program.' using errcode = '42501';
  end if;
  select p.tenant_id into _tenant from public.programs p where p.id = _program;
  if _tenant is null then
    raise exception 'That program does not exist.' using errcode = 'P0002';
  end if;
  if _rows is null or jsonb_typeof(_rows) <> 'array' or jsonb_array_length(_rows) = 0 then
    raise exception 'import_startups: expected a non-empty list of rows' using errcode = '22023';
  end if;
  if jsonb_array_length(_rows) > 200 then
    raise exception 'Import at most 200 startups at a time.' using errcode = '22023';
  end if;
  for _r in select value from jsonb_array_elements(_rows) loop
    _name := nullif(trim(_r ->> 'name'), '');
    if _name is null or length(_name) > 200 then
      raise exception 'Line %: the startup name is missing or too long.', coalesce(_r ->> 'line', '?') using errcode = '22023';
    end if;
    insert into public.startups (tenant_id, name, sector, website, founded_year)
    values (
      _tenant,
      _name,
      nullif(trim(_r ->> 'sector'), ''),
      nullif(trim(_r ->> 'website'), ''),
      nullif(_r ->> 'founded_year', '')::smallint
    )
    returning id into _id;
    insert into public.enrollments (tenant_id, startup_id, program_id) values (_tenant, _id, _program);
    row_line := (_r ->> 'line')::integer;
    new_startup_id := _id;
    return next;
  end loop;
end $$;

-- 4. The latest invitation for each founder in a program, so a manager can see what is held,
-- sent, skipped or failed. Managers cannot read email_outbox itself; this shows only their
-- program's founders. Status is null for a founder who was never invited.
create function public.program_invites(_program uuid)
returns table (startup_id uuid, user_id uuid, email text, status text, detail text, changed_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not (coalesce(public.is_merstra_admin(), false) or coalesce(public.manages_program(_program), false)) then
    raise exception 'You do not manage this program.' using errcode = '42501';
  end if;
  return query
    select distinct on (sm.startup_id, sm.user_id)
      sm.startup_id, sm.user_id, pr.email, o.status, o.detail, coalesce(o.sent_at, o.created_at)
    from public.enrollments e
    join public.startup_members sm on sm.startup_id = e.startup_id
    join public.profiles pr on pr.id = sm.user_id
    left join public.email_outbox o
      on o.template = 'invitation' and o.tenant_id = e.tenant_id and lower(o.to_email) = lower(pr.email)
    where e.program_id = _program
    order by sm.startup_id, sm.user_id, o.created_at desc nulls last;
end $$;

revoke execute on function public.import_startups(uuid, jsonb), public.program_invites(uuid) from public, anon;
grant execute on function public.import_startups(uuid, jsonb), public.program_invites(uuid) to authenticated, service_role;
