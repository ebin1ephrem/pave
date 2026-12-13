-- Co-founders. Additive only: one trigger and two functions. No existing policy changes.
-- Every founder has their own account; a startup has at most 5 (MAX_FOUNDERS_PER_STARTUP in
-- supabase/functions/_shared/founders.ts says the same).

-- 1. At most 5 founders per startup, on every path that adds one: a founder adding a co-founder,
-- a manager's Invite or Resend, and the CSV import. The startup row is locked first, so two adds
-- at the same moment cannot both pass. Re-adding someone who is already a founder is not counted.
create function public.startup_members_cap() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  _n integer;
begin
  perform 1 from public.startups s where s.id = new.startup_id for update;
  if exists (select 1 from public.startup_members sm where sm.startup_id = new.startup_id and sm.user_id = new.user_id) then
    return new;
  end if;
  select count(*) into _n from public.startup_members sm where sm.startup_id = new.startup_id;
  if _n >= 5 then
    raise exception 'A startup can have at most 5 founders.' using errcode = '23514';
  end if;
  return new;
end $$;
revoke execute on function public.startup_members_cap() from public, anon, authenticated;

create trigger startup_members_cap before insert on public.startup_members
  for each row execute function public.startup_members_cap();

-- 2. Adds an existing account to a startup as a founder. Called by the pave function with the
-- caller's own sign-in (after it has created the account and checked the address), so the rights
-- below are the caller's and the audit trigger on startup_members records the caller as the actor.
-- Allowed: a founder of that startup, a manager of its program, a Merstra admin.
-- Returns true when the person was added, false when they were already a founder.
create function public.add_cofounder(_startup uuid, _user uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null
     or not (coalesce(public.is_merstra_admin(), false)
             or coalesce(public.is_startup_member(_startup), false)
             or coalesce(public.manages_startup(_startup), false)) then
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
  return true;
end $$;
revoke execute on function public.add_cofounder(uuid, uuid) from public, anon;
grant execute on function public.add_cofounder(uuid, uuid) to authenticated, service_role;

-- 3. The founders of one startup, for its profile page: name, email, and whether they have
-- signed in yet. Founders cannot read each other's profiles directly. Allowed: a founder of that
-- startup, a manager of its program, a Merstra admin. No user ids are returned.
create function public.startup_founders(_startup uuid)
returns table (full_name text, email text, status text, added_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not (coalesce(public.is_merstra_admin(), false)
          or coalesce(public.is_startup_member(_startup), false)
          or coalesce(public.manages_startup(_startup), false)) then
    raise exception 'You cannot see this startup''s founders.' using errcode = '42501';
  end if;
  return query
    select p.full_name, p.email,
           case when u.last_sign_in_at is not null then 'joined' else 'invited' end,
           sm.created_at
    from public.startup_members sm
    join public.profiles p on p.id = sm.user_id
    left join auth.users u on u.id = sm.user_id
    where sm.startup_id = _startup
    order by sm.created_at, p.email;
end $$;
revoke execute on function public.startup_founders(uuid) from public, anon;
grant execute on function public.startup_founders(uuid) to authenticated, service_role;
