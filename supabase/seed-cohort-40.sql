-- ==================================================================================================
--  STAGING ONLY. NEVER RUN THIS ON PRODUCTION.
--
--  Rehearsal data for generating PDF reports at cohort size: one organisation, one program named
--  'Rehearsal cohort (placeholder)' and 40 startups. It is NOT a migration and must never be moved
--  into supabase/migrations. Every user it creates has an example.org address (reserved, cannot
--  receive mail) and no password, so nobody can sign in as them and no email can go out.
--
--  Guard: the script refuses to run unless this session first sets
--      set pave.allow_rehearsal_seed = 'staging';
--  Type that by hand, on staging, on purpose.
--
--  Re-runnable: it deletes only its own rows (the rehearsal organisation, which removes its
--  program, startups, enrollments, checkpoints, answers, evidence, plans and report rows, and the
--  rehearsal.*@example.org users) and creates them again. Stored PDF files in the reports bucket are
--  not removed by SQL: delete rehearsal reports from the Profiles screen first if you want them gone.
--
--  To see the program you need to manage it. Optionally, after the script, add your own staging
--  account as its manager (replace the placeholder; do not commit a real address):
--      insert into public.program_managers (program_id, user_id)
--      select md5('rehearsal:program')::uuid, id from public.profiles where email = '<your staging login>';
--      insert into public.tenant_members (tenant_id, user_id, role)
--      select md5('rehearsal:tenant')::uuid, id, 'manager' from public.profiles where email = '<your staging login>'
--      on conflict do nothing;
--
--  The 40 startups:
--     1-34  Benchmark submitted, varied positions per dimension:
--            1-10 strong proof (evidence on every answer, accepted),
--           11-22 partial proof (every second answer; mixed review outcomes),
--           23-34 heavy evidence gaps (every sixth answer; some rejected).
--           Startups 5, 17 and 29 have very long names; 3, 17 and 30 have long plan text.
--    35-37  Not submitted (35 and 36 in progress, 37 not started).
--    38-40  Benchmark submitted with no evidence at all.
--  No scores are seeded: the scoring engine computes them from the answers and evidence.
-- ==================================================================================================
begin;

do $$
begin
  if coalesce(current_setting('pave.allow_rehearsal_seed', true), '') <> 'staging' then
    raise exception 'Refusing to run: this is a staging-only rehearsal script. Run "set pave.allow_rehearsal_seed = ''staging'';" first, on staging only.';
  end if;
end $$;

-- Remove the previous rehearsal run (its own rows only).
delete from public.tenants where id = md5('rehearsal:tenant')::uuid;
delete from auth.users where email like 'rehearsal.%@example.org';

-- People: one manager and one founder per startup.
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select md5('rehearsal:user:' || u)::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'rehearsal.' || u || '@example.org', '{}', jsonb_build_object('full_name', 'Rehearsal ' || replace(u, '.', ' ')), now(), now()
from unnest(array['manager'] || array(select 'founder.' || lpad(n::text, 2, '0') from generate_series(1, 40) n)) u;

insert into public.tenants (id, name, type, country)
values (md5('rehearsal:tenant')::uuid, 'Rehearsal incubator (placeholder)', 'incubator', 'India');
insert into public.tenant_members (tenant_id, user_id, role)
values (md5('rehearsal:tenant')::uuid, md5('rehearsal:user:manager')::uuid, 'manager');
insert into public.programs (id, tenant_id, name, start_date, end_date, sector_tags, status)
values (md5('rehearsal:program')::uuid, md5('rehearsal:tenant')::uuid, 'Rehearsal cohort (placeholder)', '2026-09-01', '2027-08-31',
        array['agritech', 'medtech', 'cleantech', 'fintech', 'edtech'], 'active');
insert into public.program_managers (program_id, user_id)
values (md5('rehearsal:program')::uuid, md5('rehearsal:user:manager')::uuid);

-- Startups. Three have very long names to test wrapping on the cover and truncation in tables.
insert into public.startups (id, tenant_id, name, sector, website, founded_year)
select md5('rehearsal:startup:' || n)::uuid, md5('rehearsal:tenant')::uuid,
       case when n in (5, 17, 29)
            then 'Rehearsal venture ' || lpad(n::text, 2, '0') || ' Integrated Smallholder Cold-Chain, Traceability and Post-Harvest Loss Reduction Cooperative Services Private Limited (Pilot Phase Two)'
            else 'Rehearsal venture ' || lpad(n::text, 2, '0') end,
       (array['agritech', 'medtech', 'cleantech', 'fintech', 'edtech'])[1 + n % 5],
       'https://rehearsal-' || n || '.example.org',
       2018 + n % 8
from generate_series(1, 40) n;
insert into public.startup_members (startup_id, user_id)
select md5('rehearsal:startup:' || n)::uuid, md5('rehearsal:user:founder.' || lpad(n::text, 2, '0'))::uuid from generate_series(1, 40) n;
insert into public.enrollments (id, tenant_id, startup_id, program_id)
select md5('rehearsal:enrollment:' || n)::uuid, md5('rehearsal:tenant')::uuid, md5('rehearsal:startup:' || n)::uuid, md5('rehearsal:program')::uuid
from generate_series(1, 40) n;

-- One row per question, as in supabase/seed.sql: the option a venture around Stage 2, 4 or 6 would pick.
create temporary table rq (ord int, question_id text, dimension text, evidence_type text, opt_low text, opt_mid text, opt_high text) on commit drop;
insert into rq values
  (0,'cus.segment_clarity','CUS','segment_problem_statement','mixed_answers','confirmed_by_interviews','confirmed_by_interviews'),
  (1,'cus.conversations','CUS','conversation_notes','a_few','many','many'),
  (2,'cus.pattern','CUS','interview_log','answers_vary','pattern_logged','pattern_logged'),
  (3,'cus.written_offer','CUS','written_offer',null,'written_and_shared','written_and_shared'),
  (4,'cus.user_testing','CUS','user_test_record',null,'feedback_recorded','feedback_changed_something'),
  (5,'cus.signed_commitment','CUS','letter_of_intent',null,'verbal_interest','signed'),
  (6,'cus.success_measures','CUS','pilot_plan',null,null,'agreed_in_writing'),
  (7,'cus.paying_customers','CUS','invoice_or_payment_record',null,null,'first_one'),
  (8,'cus.pipeline','CUS','pipeline_list',null,null,null),
  (9,'cus.retention','CUS','retention_data',null,null,null),
  (10,'prd.what_exists','PRD','design_document','written_plan','works_in_own_tests','works_near_real_use'),
  (11,'prd.build_plan','PRD','design_document','buildable_plan','buildable_plan','buildable_plan'),
  (12,'prd.testing_done','PRD','test_report',null,'measured','retested'),
  (13,'prd.key_measure','PRD','test_report',null,'measured_own_tests','measured_in_field'),
  (14,'prd.iteration','PRD','test_report',null,'changed_not_retested','changed_and_retested'),
  (15,'prd.environment','PRD','field_trial_log',null,'own_lab','external_site'),
  (16,'prd.consistency','PRD','performance_data',null,null,null),
  (17,'prd.support','PRD','volume_records',null,null,null),
  (18,'biz.who_pays','BIZ','written_model','written','written','written'),
  (19,'biz.cost_and_price','BIZ','cost_price_sheet',null,'own_estimates','real_figures'),
  (20,'biz.price_tested','BIZ','price_discussion_record',null,'adjusted','paid_or_committed'),
  (21,'biz.unit_margin','BIZ','cost_price_sheet',null,'rough','from_real_figures'),
  (22,'biz.routes_to_market','BIZ','go_to_market_plan',null,'general_list','named_plan'),
  (23,'biz.test_sales','BIZ','invoice_or_payment_record',null,null,'a_few'),
  (24,'biz.delivery_plan','BIZ','delivery_plan',null,null,'written_plan'),
  (25,'biz.growth_review','BIZ','growth_plan',null,null,null),
  (26,'mot.hard_to_copy','MOT','uniqueness_note','cannot_say','written','written'),
  (27,'mot.existing_check','MOT','search_notes','started','started','risk_reviewed'),
  (28,'mot.ownership','MOT','ownership_agreement','verbal','signed','signed'),
  (29,'mot.protection_route','MOT','protection_plan',null,'written_plan','written_plan'),
  (30,'mot.preparation','MOT','draft_applications',null,'on_our_own','with_professional'),
  (31,'mot.record_keeping','MOT','record_keeping',null,'informal','standard_and_confidential'),
  (32,'mot.formal_protection','MOT','filing_receipt',null,null,'first_in_place'),
  (33,'mot.business_link','MOT','protection_revenue_plan',null,null,null),
  (34,'tea.core_team','TEA','role_map','in_talks','roles_owned','roles_owned'),
  (35,'tea.gaps','TEA','gap_list',null,'written','written'),
  (36,'tea.rhythm','TEA','weekly_tracker',null,'weekly_recorded','kept_over_time'),
  (37,'tea.advisers','TEA','adviser_list',null,'names_only','active_independent'),
  (38,'tea.hiring_plan','TEA','hiring_plan',null,'informal','written'),
  (39,'tea.founder_agreement','TEA','founder_agreement',null,'verbal','signed'),
  (40,'tea.functions_covered','TEA','role_map',null,null,'covered_uneven'),
  (41,'tea.leadership','TEA','governance_records',null,null,null),
  (42,'cap.runway_view','CAP','budget_runway_sheet','budget','budget','budget'),
  (43,'cap.pitch','CAP','pitch_deck','partial','with_data','with_data'),
  (44,'cap.milestones','CAP','milestone_list',null,'listed','tied_to_amounts'),
  (45,'cap.funder_progress','CAP','outreach_plan',null,'plan_no_contact','live'),
  (46,'cap.use_of_funds','CAP','use_of_funds_statement',null,null,'written'),
  (47,'cap.document_set','CAP','funder_document_set',null,null,'full_set'),
  (48,'cap.commitments','CAP','commitment_letter',null,null,'verbal'),
  (49,'cap.controls','CAP','runway_plan',null,null,null);

-- Who answers what. tier varies by startup and dimension, so positions and bottlenecks differ.
--   evidence_every: 1 = proof on every answer, 2 = every second, 6 = every sixth, 0 = none.
create temporary table rplan (n int, dims text[], evidence_every int, submitted boolean) on commit drop;
insert into rplan
select n,
       case when n = 35 then array['CUS','PRD','BIZ'] when n = 36 then array['CUS'] else array['CUS','PRD','BIZ','MOT','TEA','CAP'] end,
       case when n between 1 and 10 then 1 when n between 11 and 22 then 2 when n between 23 and 34 then 6 when n in (35, 36) then 2 else 0 end,
       n <= 34 or n >= 38
from generate_series(1, 40) n
where n <> 37;

create temporary table ranswer on commit drop as
select p.n, q.ord, q.question_id, q.dimension, q.evidence_type, p.evidence_every,
       case (array['low', 'mid', 'high'])[1 + (p.n + 2 * array_position(array['CUS','PRD','BIZ','MOT','TEA','CAP'], q.dimension)) % 3]
         when 'low' then q.opt_low when 'mid' then q.opt_mid else q.opt_high end as option_id
from rplan p join rq q on q.dimension = any (p.dims);
delete from ranswer where option_id is null;

insert into public.responses (checkpoint_id, question_id, option_id, narrative, entered_by)
select c.id, a.question_id, a.option_id,
       case when a.n in (3, 17, 30) and a.ord % 10 = 0
            then repeat('A long free-text note written by the founder to test layout and wrapping across several lines. ', 6)
       end,
       md5('rehearsal:user:founder.' || lpad(a.n::text, 2, '0'))::uuid
from ranswer a
join public.checkpoints c on c.enrollment_id = md5('rehearsal:enrollment:' || a.n)::uuid and c.type = 'benchmark';

-- Evidence, with varied review outcomes. Startups 38-40 get none.
insert into public.evidence (checkpoint_id, kind, url, evidence_type, dimension, question_id, uploaded_by, review_status, review_note)
select c.id, 'link', 'https://example.org/rehearsal-evidence/' || a.n || '/' || a.question_id,
       a.evidence_type, a.dimension::public.dimension_code, a.question_id,
       md5('rehearsal:user:founder.' || lpad(a.n::text, 2, '0'))::uuid,
       (case when a.n <= 10 then 'accepted'
             when a.n <= 22 then (array['accepted', 'pending', 'weak', 'accepted'])[1 + (a.ord + a.n) % 4]
             else (array['pending', 'rejected', 'weak'])[1 + (a.ord + a.n) % 3] end)::public.review_status,
       case when a.n > 22 and (a.ord + a.n) % 3 = 1
            then 'This document does not show what the answer claims. ' || repeat('Please attach the signed version with dates and both parties named. ', 3)
       end
from ranswer a
join public.checkpoints c on c.enrollment_id = md5('rehearsal:enrollment:' || a.n)::uuid and c.type = 'benchmark'
where a.evidence_every > 0 and a.ord % a.evidence_every = 0;

-- Submit the Benchmark for 1-34 and 38-40.
update public.checkpoints c set status = 'submitted', submitted_at = now() - (e.n || ' hours')::interval, framework_version = '1',
       submitted_by = md5('rehearsal:user:founder.' || lpad(e.n::text, 2, '0'))::uuid
from (select n, md5('rehearsal:enrollment:' || n)::uuid as id from rplan where submitted) e
where c.enrollment_id = e.id and c.type = 'benchmark';

-- Plans with long action text for 3, 17 and 30, to test wrapping in "Suggested next actions".
insert into public.plans (id, checkpoint_id, success_statement)
select md5('rehearsal:plan:' || n)::uuid, c.id,
       'By the end of this quarter the venture can show signed, paid commitments from at least three buyers in two districts.'
from unnest(array[3, 17, 30]) n
join public.checkpoints c on c.enrollment_id = md5('rehearsal:enrollment:' || n)::uuid and c.type = 'benchmark';
insert into public.plan_actions (plan_id, dimension, action, proof, owner, position)
select md5('rehearsal:plan:' || n)::uuid, d::public.dimension_code,
       'Run a structured series of follow-up conversations with every buyer who expressed interest during the pilot, record each objection verbatim, and turn the three most common objections into a revised written offer that names price, delivery terms, quality guarantees and the support the venture will provide after the sale.',
       'Signed letters of intent', 'Founder + manager', p
from unnest(array[3, 17, 30]) n
cross join unnest(array['CUS', 'BIZ', 'CAP']) with ordinality as x(d, p);

commit;

-- What was created (counts only; no addresses).
select case when s.name like '%Pilot Phase Two%' then left(s.name, 24) || '... (long name)' else s.name end as startup,
       c.status,
       (select count(*) from public.responses r where r.checkpoint_id = c.id) as answers,
       (select count(*) from public.evidence v where v.checkpoint_id = c.id) as evidence
from public.startups s
join public.enrollments e on e.startup_id = s.id
join public.checkpoints c on c.enrollment_id = e.id and c.type = 'benchmark'
where s.tenant_id = md5('rehearsal:tenant')::uuid
order by s.name;
