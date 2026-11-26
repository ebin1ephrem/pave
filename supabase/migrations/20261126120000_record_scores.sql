-- Saving system scores safely when two people open the same results at once.
-- For each checkpoint and dimension, a new row is added only if it differs from the latest stored
-- one. A per-(checkpoint, dimension) lock makes concurrent callers take turns, so the second sees
-- the first one's row instead of adding a duplicate. Returns the current row for every input.
create function public.record_scores(_rows jsonb) returns setof public.scores
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
  latest public.scores;
  added public.scores;
begin
  for r in select * from jsonb_array_elements(_rows) loop
    if not public.manages_enrollment(public.checkpoint_enrollment((r ->> 'checkpoint_id')::uuid)) then
      raise exception 'Not allowed';
    end if;
    perform pg_advisory_xact_lock(hashtext('pave-score:' || (r ->> 'checkpoint_id') || ':' || (r ->> 'dimension')));
    select * into latest from public.scores
    where checkpoint_id = (r ->> 'checkpoint_id')::uuid and dimension = r ->> 'dimension'
    order by computed_at desc, id desc limit 1;
    if latest.id is not null
       and latest.system_stage = (r ->> 'system_stage')::smallint
       and latest.confidence::text = r ->> 'confidence'
       and latest.rationale = r ->> 'rationale'
       and latest.anchor_stage is not distinct from (r ->> 'anchor_stage')::smallint
       and latest.framework_version = r ->> 'framework_version' then
      return next latest;
    else
      insert into public.scores (checkpoint_id, dimension, system_stage, confidence, rationale, anchor_stage,
                                 evidence_used, evidence_missing, framework_version)
      values ((r ->> 'checkpoint_id')::uuid, r ->> 'dimension', (r ->> 'system_stage')::smallint,
              (r ->> 'confidence')::public.confidence, r ->> 'rationale', (r ->> 'anchor_stage')::smallint,
              coalesce(r -> 'evidence_used', '[]'), coalesce(r -> 'evidence_missing', '[]'), r ->> 'framework_version')
      returning * into added;
      return next added;
    end if;
  end loop;
end $$;

revoke execute on function public.record_scores(jsonb) from public, anon;
grant execute on function public.record_scores(jsonb) to authenticated;

-- Scores are now written only through record_scores.
drop policy scores_insert on public.scores;
revoke insert on public.scores from authenticated;
