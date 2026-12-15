-- Score checks: what a stored score row must look like, and when record_scores may store one.
--
-- Already enforced, unchanged here: stage 1-9 and anchor 1-9 (stage_number), confidence
-- (enum), dimension (dimension_code), framework_version not null, the checkpoint foreign key,
-- and the rule that a stored score can never be changed (scores_immutable). Signed-in users
-- write scores only through record_scores.
--
-- Not added, by decision: no unique rule on (checkpoint, dimension, version), because scores are
-- append-only and a new row under the same version is normal when a result changes; no mode
-- column; the check of the row's version against the checkpoint's waits for the version
-- retention spec (docs/version-retention-spec.md section 1).
--
-- G1-G3 are added NOT VALID: every new row is checked, existing rows are not, so this migration
-- cannot fail on old data. To validate them later, first count any existing row that would fail:
--
--   select count(*) filter (where length(trim(rationale)) = 0)                                as empty_rationale,
--          count(*) filter (where framework_version !~ '^[0-9]+(\.[0-9]+)*$')                 as bad_version,
--          count(*) filter (where jsonb_typeof(evidence_used) <> 'array'
--                              or jsonb_typeof(evidence_missing) <> 'array')                 as not_arrays
--   from public.scores;
--
-- When all three are 0, validate (this reads every row but takes no lock that blocks inserts):
--
--   alter table public.scores validate constraint scores_rationale_not_empty;
--   alter table public.scores validate constraint scores_framework_version_format;
--   alter table public.scores validate constraint scores_evidence_lists_are_arrays;
--
-- Scores cannot be changed, so a failing old row cannot be fixed in place: leave that constraint
-- NOT VALID, or decide with Merstra what to do with the row.

-- G1. A rationale is never empty.
alter table public.scores
  add constraint scores_rationale_not_empty check (length(trim(rationale)) > 0) not valid;

-- G2. The framework version is a number with optional parts, e.g. "1" or "1.1" (as on reports).
alter table public.scores
  add constraint scores_framework_version_format check (framework_version ~ '^[0-9]+(\.[0-9]+)*$') not valid;

-- G3. The evidence lists are JSON arrays.
alter table public.scores
  add constraint scores_evidence_lists_are_arrays
  check (jsonb_typeof(evidence_used) = 'array' and jsonb_typeof(evidence_missing) = 'array') not valid;

-- G4. record_scores stores scores only for a submitted (or reviewed) checkpoint. Same signature,
-- result and behaviour as 20261126120000_record_scores otherwise.
create or replace function public.record_scores(_rows jsonb) returns setof public.scores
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
    if not public.checkpoint_is_submitted((r ->> 'checkpoint_id')::uuid) then
      raise exception 'Scores are stored only for a submitted checkpoint.';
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
