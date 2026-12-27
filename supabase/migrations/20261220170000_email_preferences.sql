-- Email preferences. Additive only: one table and three functions. No existing table, policy or
-- function changes.
--
-- Decision: a person can turn off REMINDER emails only (7 days before, 3 days before, overdue).
-- Invitations, evidence requests and "checkpoint opened" emails always go out, so they have no
-- setting here.
--
-- One row per person, keyed by user id and nothing else, so the retention, export and delete work
-- can include it with a single "where user_id = ..." (and the row goes with the account: deleting
-- the profile, or the account behind it, deletes the row). No row means the defaults: reminders on.

create table public.email_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  reminders boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Row level security on, with no policies: nobody reads or writes the table directly. Signed-in
-- people use the two functions below; the unsubscribe link uses the service-only function.
alter table public.email_preferences enable row level security;
revoke all on public.email_preferences from public, anon, authenticated;

-- The signed-in caller's own preferences. One row; reminders is true when they never changed it.
create function public.get_email_preferences()
returns table (reminders boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  _me uuid := (select auth.uid());
begin
  if _me is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    select coalesce((select ep.reminders from public.email_preferences ep where ep.user_id = _me), true);
end $$;
revoke execute on function public.get_email_preferences() from public, anon, authenticated;
grant execute on function public.get_email_preferences() to authenticated;

-- Turns the signed-in caller's own reminder emails on or off. Returns the new value.
create function public.set_reminder_preference(_on boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  _me uuid := (select auth.uid());
begin
  if _me is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if _on is null then
    raise exception 'Choose on or off.' using errcode = '22023';
  end if;
  insert into public.email_preferences (user_id, reminders, updated_at)
  values (_me, _on, now())
  on conflict (user_id) do update set reminders = excluded.reminders, updated_at = excluded.updated_at;
  return _on;
end $$;
revoke execute on function public.set_reminder_preference(boolean) from public, anon, authenticated;
grant execute on function public.set_reminder_preference(boolean) to authenticated;

-- Turns reminder emails off for one person. Only for the pave function's unsubscribe link
-- (service role), after it has checked the link's signed token. Says nothing about whether the
-- account exists: an unknown id changes nothing and raises nothing.
create function public.unsubscribe_reminders(_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.email_preferences (user_id, reminders, updated_at)
  select p.id, false, now() from public.profiles p where p.id = _user
  on conflict (user_id) do update set reminders = false, updated_at = excluded.updated_at;
end $$;
revoke execute on function public.unsubscribe_reminders(uuid) from public, anon, authenticated;
grant execute on function public.unsubscribe_reminders(uuid) to service_role;
