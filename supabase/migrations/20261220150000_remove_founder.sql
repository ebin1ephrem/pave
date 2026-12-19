-- Remove founder. Additive only: one function. No existing table, policy or function changes.
-- A program manager or customer admin removes one founder from one startup; to correct an email
-- address they remove the founder and invite the right address (there is no edit-email option).

-- Removes one founder from one startup and returns how many founders the startup has left.
-- Allowed: a manager of a program the startup is enrolled in, or a customer admin of its tenant
-- (manages_startup, the check the other manager functions use). Everyone else, a signed-out
-- caller or a founder included, gets "Not allowed".
-- Only the membership goes, so the 5-founder slot is free again (startup_members_cap counts
-- memberships). The startup, its enrollments, answers, evidence, scores, overrides and reports
-- stay, and so does the person's account. Their invitations for this startup that have not gone
-- out yet (held by an import, or still queued) are marked skipped, so none is sent after removal.
-- The audit log gets one remove_founder event with ids only; the startup_members trigger also
-- records the deleted row, as for every membership change.
create function public.remove_founder(_startup uuid, _founder uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  _tenant uuid;
  _name text;
  _email text;
  _left integer;
begin
  if (select auth.uid()) is null or not coalesce(public.manages_startup(_startup), false) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  -- Lock the startup first, as the cap trigger does, so two removals at the same moment cannot
  -- both pass the last-founder check.
  select s.tenant_id, s.name into _tenant, _name from public.startups s where s.id = _startup for update;
  if _tenant is null then
    raise exception 'That startup does not exist.' using errcode = 'P0002';
  end if;
  if _founder is null
     or not exists (select 1 from public.startup_members sm where sm.startup_id = _startup and sm.user_id = _founder) then
    raise exception 'That person is not a founder of this startup.' using errcode = 'P0002';
  end if;
  if (select count(*) from public.startup_members sm where sm.startup_id = _startup) <= 1 then
    raise exception 'A startup must keep at least one founder. Invite another founder first, then remove this one.'
      using errcode = '23514';
  end if;

  select p.email into _email from public.profiles p where p.id = _founder;
  delete from public.startup_members sm where sm.startup_id = _startup and sm.user_id = _founder;

  -- Unsent founder invitations to this address in this tenant: those for this startup, or all of
  -- them when the person is no longer a founder of any other startup in the tenant.
  if _email is not null then
    update public.email_outbox o
    set status = 'skipped', detail = 'Founder removed'
    where o.template = 'invitation'
      and o.status in ('held', 'queued')
      and o.tenant_id = _tenant
      and lower(o.to_email) = lower(_email)
      and coalesce(o.payload ->> 'role', 'founder') = 'founder'
      and (o.payload ->> 'context' = _name
           or not exists (select 1 from public.startup_members sm
                          join public.startups s on s.id = sm.startup_id
                          where sm.user_id = _founder and s.tenant_id = _tenant));
  end if;

  perform public.audit_event((select auth.uid()), 'remove_founder', 'startup_members', _founder::text, _tenant,
                             jsonb_build_object('startup_id', _startup, 'user_id', _founder));

  select count(*) into _left from public.startup_members sm where sm.startup_id = _startup;
  return _left;
end $$;
revoke execute on function public.remove_founder(uuid, uuid) from public, anon, authenticated;
grant execute on function public.remove_founder(uuid, uuid) to authenticated;
