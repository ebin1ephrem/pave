-- Security fixes from docs/security-review-2026-12-22.md: B1, S8, S9 and S10.
-- No existing migration is edited. founder_can_edit and reopen_checkpoint are not touched.

-- ---------------------------------------------------------------------------
-- B1. A person cannot change the email on their own profile.
-- ---------------------------------------------------------------------------
-- The app writes no profile column from the browser; names come from invitations (Auth metadata,
-- copied by handle_new_user). Signed-in users keep the right to change their own name only, through
-- the existing profiles_update policy. Visitors (anon) never had table rights (baseline).
revoke update on public.profiles from authenticated, anon;
grant update (full_name) on public.profiles to authenticated;

-- profiles.email always follows the sign-in email: copied when the account is created
-- (handle_new_user) and now also whenever the sign-in email changes.
create function public.sync_profile_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = new.email where id = new.id and email is distinct from new.email;
  return new;
end $$;
revoke execute on function public.sync_profile_email() from public, anon, authenticated;

create trigger on_auth_user_email_changed after update of email on auth.users
  for each row execute function public.sync_profile_email();

-- Repair any profile email that was changed before this migration.
update public.profiles p set email = u.email
from auth.users u
where u.id = p.id and p.email is distinct from u.email;

-- The accounts for a list of email addresses, by their sign-in (auth) email, never by
-- profiles.email. For the pave server function only (service role), which finds existing accounts
-- before inviting. Case is ignored; emails come back lower-case.
create function public.auth_user_ids(_emails text[])
returns table (email text, user_id uuid)
language sql stable security definer set search_path = '' as $$
  select lower(u.email)::text, u.id
  from auth.users u
  where u.email is not null and lower(u.email) = any (select lower(e) from unnest(_emails) e);
$$;
revoke execute on function public.auth_user_ids(text[]) from public, anon, authenticated;
grant execute on function public.auth_user_ids(text[]) to service_role;

-- ---------------------------------------------------------------------------
-- S8. complete_plan_action touches only evidence of the plan's own enrollment.
-- ---------------------------------------------------------------------------
-- The evidence link and the done and proof fields are set only by complete_plan_action. Managers
-- keep writing the fields their plan editor saves (src/manager/collab.ts).
revoke insert, update on public.plan_actions from authenticated;
grant insert (plan_id, dimension, action, proof, owner, evidence_type, question_id, due_date, position)
  on public.plan_actions to authenticated;
grant update (dimension, action, proof, owner, evidence_type, question_id, due_date, position)
  on public.plan_actions to authenticated;

-- As in 20261217120000_checkpoint_setup.sql, except: an evidence_id that does not belong to this
-- enrollment is ignored (never deleted, never carried forward).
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
  own_evidence uuid;
begin
  select * into a from public.plan_actions where id = _action;
  if a.id is null then raise exception 'Not found'; end if;
  select c.* into src from public.checkpoints c join public.plans p on p.checkpoint_id = c.id where p.id = a.plan_id;
  enrollment := src.enrollment_id;
  if not (public.is_enrollment_founder(enrollment) or public.manages_enrollment(enrollment)) then
    raise exception 'Not allowed';
  end if;

  -- The linked evidence, only when it belongs to this same enrollment.
  select ev.id into own_evidence
  from public.evidence ev join public.checkpoints c on c.id = ev.checkpoint_id
  where ev.id = a.evidence_id and c.enrollment_id = enrollment;

  if not _done then
    if own_evidence is not null and public.checkpoint_is_editable((select checkpoint_id from public.evidence where id = own_evidence)) then
      delete from public.evidence where id = own_evidence;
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

  if next_cp is not null and a.evidence_type is not null and own_evidence is null then
    insert into public.evidence (checkpoint_id, kind, url, storage_path, file_name, evidence_type, dimension, question_id, uploaded_by)
    values (next_cp, case when _url is null then 'file'::public.evidence_kind else 'link'::public.evidence_kind end,
            _url, _storage_path, _file_name, a.evidence_type, a.dimension, a.question_id, (select auth.uid()))
    returning id into new_evidence;
  end if;

  update public.plan_actions
  set status = 'done', done_at = now(), done_by = (select auth.uid()),
      proof_url = _url, proof_storage_path = _storage_path, proof_file_name = _file_name,
      evidence_id = coalesce(new_evidence, own_evidence)
  where id = _action;
end $$;

-- ---------------------------------------------------------------------------
-- S9. add_cofounder is called only by the pave function, for a named caller.
-- ---------------------------------------------------------------------------
-- The pave function checks the address, the shared-mailbox warning and the rate limits first, then
-- calls this with the service role and the caller's id. Signed-in users can no longer call it.
drop function public.add_cofounder(uuid, uuid);

-- Allowed for _actor: a founder of that startup, a customer admin of its tenant, a manager of a
-- program it is enrolled in (the same rule as is_startup_member / manages_startup), or a Merstra
-- admin. Returns true when the person was added, false when they were already a founder.
create function public.add_cofounder(_startup uuid, _user uuid, _actor uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  _tenant uuid;
begin
  select s.tenant_id into _tenant from public.startups s where s.id = _startup;
  if _actor is null or _tenant is null or not (
       exists (select 1 from public.platform_admins pa where pa.user_id = _actor)
    or exists (select 1 from public.startup_members sm where sm.startup_id = _startup and sm.user_id = _actor)
    or exists (select 1 from public.tenant_members tm
               where tm.tenant_id = _tenant and tm.user_id = _actor and tm.role = 'customer_admin')
    or exists (select 1 from public.enrollments e
               join public.programs p on p.id = e.program_id
               where e.startup_id = _startup
                 and (exists (select 1 from public.program_managers pm
                              join public.tenant_members tm on tm.tenant_id = p.tenant_id and tm.user_id = pm.user_id
                              where pm.program_id = p.id and pm.user_id = _actor)
                      or exists (select 1 from public.tenant_members tm
                                 where tm.tenant_id = p.tenant_id and tm.user_id = _actor and tm.role = 'customer_admin')))
  ) then
    raise exception 'You cannot add founders to this startup.' using errcode = '42501';
  end if;
  if _user is null then
    raise exception 'Choose who to add.' using errcode = '22023';
  end if;
  if exists (select 1 from public.startup_members sm where sm.startup_id = _startup and sm.user_id = _user) then
    return false;
  end if;
  -- The cap trigger refuses a sixth founder.
  insert into public.startup_members (startup_id, user_id) values (_startup, _user);
  -- The row trigger runs under the service role, so the caller is recorded here as the actor.
  perform public.audit_event(_actor, 'add_cofounder', 'startup_members', _user::text, _tenant,
                             jsonb_build_object('startup_id', _startup));
  return true;
end $$;
revoke execute on function public.add_cofounder(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.add_cofounder(uuid, uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- S10. Startup websites and plan proof links are http or https only.
-- ---------------------------------------------------------------------------
-- NOT VALID: existing rows are not checked (so they cannot block this migration); every new or
-- changed value is. To check old rows later: alter table ... validate constraint ...
alter table public.startups
  add constraint startups_website_http check (website is null or website ~* '^https?://') not valid;
alter table public.plan_actions
  add constraint plan_actions_proof_url_http check (proof_url is null or proof_url ~* '^https?://') not valid;

-- As in 20261214120000_startup_import.sql, with a clear message for a website that is not http(s)
-- instead of the constraint error.
create or replace function public.import_startups(_program uuid, _rows jsonb)
returns table (row_line integer, new_startup_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  _tenant uuid;
  _r jsonb;
  _id uuid;
  _name text;
  _website text;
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
    _website := nullif(trim(_r ->> 'website'), '');
    if _website is not null and _website !~* '^https?://' then
      raise exception 'Line %: the website must start with http:// or https://.', coalesce(_r ->> 'line', '?') using errcode = '22023';
    end if;
    insert into public.startups (tenant_id, name, sector, website, founded_year)
    values (
      _tenant,
      _name,
      nullif(trim(_r ->> 'sector'), ''),
      _website,
      nullif(_r ->> 'founded_year', '')::smallint
    )
    returning id into _id;
    insert into public.enrollments (tenant_id, startup_id, program_id) values (_tenant, _id, _program);
    row_line := (_r ->> 'line')::integer;
    new_startup_id := _id;
    return next;
  end loop;
end $$;
