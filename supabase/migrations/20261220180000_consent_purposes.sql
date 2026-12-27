-- Consent purposes. Additive except for two dropped policies; no applied migration is edited.
--
-- Founders see one data notice (essential use: required to use PAVE) and two separate, optional
-- choices: anonymised research use and marketing. Declining either keeps full access. Analytics is
-- not asked: the product does not use it.
--
-- 1. consent_events: an append-only history. One row per decision: who, which purpose, granted or
--    not, under which text version, when, and from where. Nobody edits or deletes a row (the rows
--    go only when the account itself is deleted).
-- 2. consents stays the current state that existing code reads (session check, Aggregate). New
--    columns record the marketing choice and the text version and date of each optional choice.
-- 3. People no longer write consents directly: the insert and update policies are dropped, so a
--    version or date can only be set by the functions below, which write for the caller only.
-- 4. record_consent (the first-sign-in screen), set_consent_choice (the consent centre, later) and
--    my_consent (read your own).
-- 5. Backfill: every existing consents row becomes an essential event and a research event under
--    the version it was given with.

-- ---------------------------------------------------------------------------
-- 1. The history
-- ---------------------------------------------------------------------------
create table public.consent_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  purpose text not null check (purpose in ('essential', 'research', 'marketing')),
  granted boolean not null,
  text_version text not null check (length(text_version) between 1 and 40),
  source text not null check (source in ('first_sign_in', 'consent_centre')),
  decided_at timestamptz not null default now()
);
create index consent_events_user_idx on public.consent_events (user_id, decided_at desc);

alter table public.consent_events enable row level security;
-- Read your own history; a Merstra admin reads all of it. No write policies: only the functions write.
create policy consent_events_select on public.consent_events for select to authenticated
  using (user_id = (select auth.uid()) or public.is_merstra_admin());
revoke all on public.consent_events from public, anon;
revoke insert, update, delete, truncate on public.consent_events from authenticated;
grant select on public.consent_events to authenticated;

-- Append-only: no row is ever changed, not even by a privileged role. (Deletes stay possible so
-- that deleting an account removes its history, through the foreign key.)
create function public.consent_events_append_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Consent history cannot be changed.' using errcode = '42501';
end $$;
create trigger consent_events_no_update before update on public.consent_events
  for each row execute function public.consent_events_append_only();

-- ---------------------------------------------------------------------------
-- 2. The current state
-- ---------------------------------------------------------------------------
-- consents.version keeps its meaning: the version of the data notice (essential use) accepted.
alter table public.consents
  add column research_version text,
  add column research_decided_at timestamptz,
  add column marketing_opt_in boolean not null default false,
  add column marketing_version text,
  add column marketing_decided_at timestamptz;

-- ---------------------------------------------------------------------------
-- 3. No direct writes
-- ---------------------------------------------------------------------------
drop policy consents_insert on public.consents;
drop policy consents_update on public.consents;

-- ---------------------------------------------------------------------------
-- 4. Functions
-- ---------------------------------------------------------------------------

-- The first-sign-in screen. Records the notice, and each optional choice the person was asked
-- about (a null choice means "not asked this time": the stored choice is kept). Writes for the
-- signed-in caller only.
create function public.record_consent(
  _notice_version text,
  _research boolean default null,
  _research_version text default null,
  _marketing boolean default null,
  _marketing_version text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  _me uuid := (select auth.uid());
begin
  if _me is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if coalesce(length(_notice_version), 0) not between 1 and 40
     or (_research is not null and coalesce(length(_research_version), 0) not between 1 and 40)
     or (_marketing is not null and coalesce(length(_marketing_version), 0) not between 1 and 40) then
    raise exception 'Each answer needs the version of the text it was given for.' using errcode = '22023';
  end if;

  insert into public.consent_events (user_id, purpose, granted, text_version, source)
  values (_me, 'essential', true, _notice_version, 'first_sign_in');
  if _research is not null then
    insert into public.consent_events (user_id, purpose, granted, text_version, source)
    values (_me, 'research', _research, _research_version, 'first_sign_in');
  end if;
  if _marketing is not null then
    insert into public.consent_events (user_id, purpose, granted, text_version, source)
    values (_me, 'marketing', _marketing, _marketing_version, 'first_sign_in');
  end if;

  insert into public.consents as c (
    user_id, version, accepted_at,
    research_opt_in, research_version, research_decided_at,
    marketing_opt_in, marketing_version, marketing_decided_at
  ) values (
    _me, _notice_version, now(),
    coalesce(_research, false), case when _research is null then null else _research_version end,
    case when _research is null then null else now() end,
    coalesce(_marketing, false), case when _marketing is null then null else _marketing_version end,
    case when _marketing is null then null else now() end
  )
  on conflict (user_id) do update set
    version = excluded.version,
    accepted_at = excluded.accepted_at,
    research_opt_in = case when _research is null then c.research_opt_in else excluded.research_opt_in end,
    research_version = case when _research is null then c.research_version else excluded.research_version end,
    research_decided_at = case when _research is null then c.research_decided_at else excluded.research_decided_at end,
    marketing_opt_in = case when _marketing is null then c.marketing_opt_in else excluded.marketing_opt_in end,
    marketing_version = case when _marketing is null then c.marketing_version else excluded.marketing_version end,
    marketing_decided_at = case when _marketing is null then c.marketing_decided_at else excluded.marketing_decided_at end;
end $$;
revoke execute on function public.record_consent(text, boolean, text, boolean, text) from public, anon, authenticated;
grant execute on function public.record_consent(text, boolean, text, boolean, text) to authenticated;

-- One optional choice changed later (the consent centre). Essential use cannot be switched off
-- here: the way out of it is deleting the account or the startup's data.
create function public.set_consent_choice(_purpose text, _granted boolean, _text_version text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  _me uuid := (select auth.uid());
begin
  if _me is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if _purpose = 'essential' then
    raise exception 'Essential use cannot be switched off. To stop it, ask for your account to be deleted.' using errcode = '22023';
  end if;
  if _purpose is null or _purpose not in ('research', 'marketing') then
    raise exception 'Unknown purpose.' using errcode = '22023';
  end if;
  if _granted is null or coalesce(length(_text_version), 0) not between 1 and 40 then
    raise exception 'Choose on or off, with the version of the text it was given for.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.consents where user_id = _me) then
    raise exception 'Accept the data notice first.' using errcode = '22023';
  end if;

  insert into public.consent_events (user_id, purpose, granted, text_version, source)
  values (_me, _purpose, _granted, _text_version, 'consent_centre');
  if _purpose = 'research' then
    update public.consents set research_opt_in = _granted, research_version = _text_version, research_decided_at = now()
    where user_id = _me;
  else
    update public.consents set marketing_opt_in = _granted, marketing_version = _text_version, marketing_decided_at = now()
    where user_id = _me;
  end if;
end $$;
revoke execute on function public.set_consent_choice(text, boolean, text) from public, anon, authenticated;
grant execute on function public.set_consent_choice(text, boolean, text) to authenticated;

-- The caller's own current consent. No row when they have never accepted the notice.
create function public.my_consent()
returns table (
  notice_version text,
  accepted_at timestamptz,
  research boolean,
  research_version text,
  research_decided_at timestamptz,
  marketing boolean,
  marketing_version text,
  marketing_decided_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
declare
  _me uuid := (select auth.uid());
begin
  if _me is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    select c.version, c.accepted_at, c.research_opt_in, c.research_version, c.research_decided_at,
           c.marketing_opt_in, c.marketing_version, c.marketing_decided_at
    from public.consents c where c.user_id = _me;
end $$;
revoke execute on function public.my_consent() from public, anon, authenticated;
grant execute on function public.my_consent() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Backfill
-- ---------------------------------------------------------------------------
-- The old screen showed the notice and the research box together, so every existing row decided
-- both: an unticked box was a "no". Both events take the row's version and date. Marketing was
-- never asked, so it stays undecided (null version) and is asked at the next sign-in.
-- The consents audit trigger is paused for this one statement: filling in the new columns is not
-- a decision by the person, and must not show in the audit log as "updated their consent".
alter table public.consents disable trigger consents_audit;
update public.consents set research_version = version, research_decided_at = accepted_at
where research_version is null;
alter table public.consents enable trigger consents_audit;

insert into public.consent_events (user_id, purpose, granted, text_version, source, decided_at)
select c.user_id, 'essential', true, c.version, 'first_sign_in', c.accepted_at from public.consents c
union all
select c.user_id, 'research', c.research_opt_in, c.version, 'first_sign_in', c.accepted_at from public.consents c;

-- Audit from here on (after the backfill, so it does not add one audit row per old record). The
-- audit row keeps ids only, like every other table: it shows that a choice was recorded, and the
-- history row itself says which.
create trigger consent_events_audit after insert or delete on public.consent_events
  for each row execute function public.write_audit_log();
