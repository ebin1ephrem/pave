-- "Download my data" on /account/privacy. Additive only: one function. No table, policy or
-- existing function changes.
--
-- public.my_data_export() returns one JSON document holding ONLY the caller's own data, found
-- from auth.uid(); it takes no parameters, so it cannot be pointed at anyone else.
--   profile              id, name, email, roles (names only), created_at
--   startup_memberships  each startup the caller is a founder of: id, name, when they joined
--   consent              the current consents row and the full consent_events history
--   email_preferences    the caller's row, or null when they never changed it
--   founder              null unless the caller is a founder. For each of their startups, each
--                        checkpoint with its answers, its evidence (file names and links, never
--                        the files or storage paths) and, once submitted, its scores, matching
--                        what the app shows a founder.
-- Left out on purpose: other people's ids (who entered, uploaded or reviewed something),
-- managers' review notes and overrides, co-founders' details, the audit log, rate-limit and
-- hashed IP data, and leads.
--
-- Each call writes one audit row: action my_data_export against the caller's profile id, with
-- no values.

create function public.my_data_export() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  _uid uuid := (select auth.uid());
  _doc jsonb;
begin
  if _uid is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'format', 'pave-my-data-1',
    'exported_at', now(),
    'profile', (
      select jsonb_build_object(
        'id', p.id,
        'full_name', p.full_name,
        'email', p.email,
        'roles', coalesce((select jsonb_agg(distinct r.role order by r.role) from public.my_roles() r), '[]'::jsonb),
        'created_at', p.created_at)
      from public.profiles p where p.id = _uid),
    'startup_memberships', coalesce((
      select jsonb_agg(jsonb_build_object('startup_id', s.id, 'startup_name', s.name, 'joined_at', sm.created_at)
                       order by sm.created_at)
      from public.startup_members sm join public.startups s on s.id = sm.startup_id
      where sm.user_id = _uid), '[]'::jsonb),
    'consent', jsonb_build_object(
      'current', (select to_jsonb(c) - 'user_id' from public.consents c where c.user_id = _uid),
      'history', coalesce((
        select jsonb_agg(jsonb_build_object('purpose', e.purpose, 'granted', e.granted, 'text_version', e.text_version,
                                            'source', e.source, 'decided_at', e.decided_at)
                         order by e.decided_at, e.id)
        from public.consent_events e where e.user_id = _uid), '[]'::jsonb)),
    'email_preferences', (
      select jsonb_build_object('reminders', ep.reminders, 'updated_at', ep.updated_at)
      from public.email_preferences ep where ep.user_id = _uid),
    'founder', case when exists (select 1 from public.startup_members where user_id = _uid) then jsonb_build_object(
      'startups', (
        select jsonb_agg(jsonb_build_object(
          'startup_id', s.id,
          'startup_name', s.name,
          'checkpoints', coalesce((
            select jsonb_agg(jsonb_build_object(
              'checkpoint_id', c.id,
              'program', pr.name,
              'type', c.type,
              'status', c.status,
              'framework_version', c.framework_version,
              'submitted_at', c.submitted_at,
              'answers', coalesce((
                select jsonb_agg(jsonb_build_object(
                  'question_id', r.question_id, 'option_id', r.option_id, 'narrative', r.narrative,
                  'carry_status', r.carry_status, 'entered_by_manager', r.entered_by_manager,
                  'updated_at', r.updated_at) order by r.question_id)
                from public.responses r where r.checkpoint_id = c.id), '[]'::jsonb),
              'evidence', coalesce((
                select jsonb_agg(jsonb_build_object(
                  'kind', ev.kind, 'file_name', ev.file_name, 'url', ev.url, 'evidence_type', ev.evidence_type,
                  'dimension', ev.dimension, 'question_id', ev.question_id, 'review_status', ev.review_status,
                  'created_at', ev.created_at) order by ev.created_at, ev.id)
                from public.evidence ev where ev.checkpoint_id = c.id), '[]'::jsonb),
              -- Founders see scores only once the checkpoint is submitted (scores_select).
              'scores', case when c.status in ('submitted', 'reviewed') then coalesce((
                select jsonb_agg(jsonb_build_object(
                  'dimension', sc.dimension, 'stage', sc.system_stage, 'confidence', sc.confidence,
                  'rationale', sc.rationale, 'framework_version', sc.framework_version,
                  'computed_at', sc.computed_at) order by sc.dimension, sc.computed_at)
                from public.scores sc where sc.checkpoint_id = c.id), '[]'::jsonb) else '[]'::jsonb end)
              order by pr.name, c.type)
            from public.enrollments en
            join public.programs pr on pr.id = en.program_id
            join public.checkpoints c on c.enrollment_id = en.id
            where en.startup_id = s.id), '[]'::jsonb))
          order by s.name)
        from public.startup_members sm join public.startups s on s.id = sm.startup_id
        where sm.user_id = _uid))
    else null end)
  into _doc;

  -- One audit row, ids only: who exported their own data, and when.
  perform public.audit_event(_uid, 'my_data_export', 'profiles', _uid::text, null);
  return _doc;
end $$;

-- Signed-in people only. Supabase's default privileges also grant new functions to anon and
-- service_role; both are taken away (with no signed-in user there is nothing to export).
revoke execute on function public.my_data_export() from public, anon, service_role;
grant execute on function public.my_data_export() to authenticated;
