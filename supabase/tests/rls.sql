-- Tenant-isolation tests. Run the whole file as one batch with a privileged role.
-- It builds its own fixtures, checks each rule as a real signed-in user, then rolls
-- everything back: no row it creates survives. The final SELECT lists every test.
create or replace function pg_temp.rls_tests() returns table (test text, passed boolean, detail text)
language plpgsql as $fn$
declare
  names text[] := '{}'; oks boolean[] := '{}'; notes text[] := '{}';
  admin uuid := gen_random_uuid(); ta1 uuid := gen_random_uuid(); m1 uuid := gen_random_uuid();
  m2 uuid := gen_random_uuid(); fa uuid := gen_random_uuid(); fb uuid := gen_random_uuid();
  fc uuid := gen_random_uuid(); x1 uuid := gen_random_uuid(); x2 uuid := gen_random_uuid();
  x3 uuid := gen_random_uuid(); x4 uuid := gen_random_uuid();
  t1 uuid; t2 uuid; p1 uuid; p1b uuid; p2 uuid; pnew uuid; se uuid; log_id bigint; loop_n int;
  rep_id uuid; rep_path text; cm uuid; counts text; counts2 text; nf int; nd int;
  sa uuid; sb uuid; sc uuid; sd uuid; ea uuid; eb uuid; ed uuid; ca uuid; cb uuid; cd uuid;
  score_a uuid; ev_a uuid; n int; n2 int; ok boolean; ok2 boolean; s text;
  sr uuid; er uuid; rf_out uuid; sq uuid; who uuid; sm2 uuid; em2 uuid; cm2 uuid;
  cu1 uuid := gen_random_uuid(); cu2 uuid := gen_random_uuid(); n3 int; ghost uuid := gen_random_uuid();
  lead_pr uuid; lead_demo uuid; lead_ph uuid; doc jsonb; doc_text text;
  pl uuid; act uuid; ev_d uuid; em text;
  two_rows jsonb := '[{"line":2,"name":"Imported A","sector":"agritech","website":"https://a.example.org","founded_year":2021},
                      {"line":3,"name":"Imported B","founded_year":null}]';
begin
  begin
    -- Fixtures -------------------------------------------------------------
    insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    select u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
           'rls-test-' || u || '@example.org', '{}', '{}', now(), now()
    from unnest(array[admin, ta1, m1, m2, fa, fb, fc, x1, x2, x3, x4]) u;
    insert into public.platform_admins (user_id) values (admin);
    insert into public.tenants (name) values ('RLS test tenant 1') returning id into t1;
    insert into public.tenants (name) values ('RLS test tenant 2') returning id into t2;
    insert into public.tenant_members (tenant_id, user_id, role)
    values (t1, ta1, 'customer_admin'), (t1, m1, 'manager'), (t2, m2, 'manager');
    insert into public.programs (tenant_id, name) values (t1, 'P1') returning id into p1;
    insert into public.programs (tenant_id, name) values (t1, 'P1b') returning id into p1b;
    insert into public.programs (tenant_id, name) values (t2, 'P2') returning id into p2;
    insert into public.program_managers (program_id, user_id) values (p1, m1), (p2, m2);
    insert into public.startups (tenant_id, name) values (t1, 'A') returning id into sa;
    insert into public.startups (tenant_id, name) values (t1, 'B') returning id into sb;
    insert into public.startups (tenant_id, name) values (t1, 'C') returning id into sc;
    insert into public.startups (tenant_id, name) values (t2, 'D') returning id into sd;
    insert into public.startup_members (startup_id, user_id) values (sa, fa), (sb, fb);
    insert into public.enrollments (tenant_id, startup_id, program_id) values (t1, sa, p1) returning id into ea;
    insert into public.enrollments (tenant_id, startup_id, program_id) values (t1, sb, p1) returning id into eb;
    insert into public.enrollments (tenant_id, startup_id, program_id) values (t1, sc, p1b);
    insert into public.enrollments (tenant_id, startup_id, program_id) values (t2, sd, p2) returning id into ed;
    select id into ca from public.checkpoints where enrollment_id = ea and type = 'benchmark';
    insert into public.checkpoint_windows (program_id, type, is_open) values (p1, 'benchmark', true);
    select id into cb from public.checkpoints where enrollment_id = eb and type = 'benchmark';
    select id into cd from public.checkpoints where enrollment_id = ed and type = 'benchmark';
    insert into public.responses (checkpoint_id, question_id, option_id, entered_by)
    values (ca, 'cus.segment_clarity', 'own_belief', fa), (cb, 'cus.segment_clarity', 'own_belief', fb),
           (cd, 'cus.segment_clarity', 'own_belief', null);
    insert into public.evidence (checkpoint_id, kind, url, evidence_type, dimension, uploaded_by)
    values (ca, 'link', 'https://example.org/a', 'conversation_notes', 'CUS', fa) returning id into ev_a;
    insert into public.scores (checkpoint_id, dimension, system_stage, confidence, rationale, framework_version)
    values (ca, 'CUS', 2, 'MEDIUM', 'test', '1') returning id into score_a;
    insert into public.scores (checkpoint_id, dimension, system_stage, confidence, rationale, framework_version)
    values (cd, 'CUS', 3, 'MEDIUM', 'test', '1');

    -- Founder A ------------------------------------------------------------
    perform set_config('request.jwt.claims', json_build_object('sub', fa, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    select count(*) into n from public.startups;
    names := names || 'founder reads only their own startup'::text; oks := oks || (n = 1); notes := notes || ('startups visible: ' || n);
    select count(*) into n from public.startups where id in (sb, sc, sd);
    select count(*) into n2 from public.responses where checkpoint_id in (cb, cd);
    names := names || 'founder cannot read another startup or its answers'::text; oks := oks || (n = 0 and n2 = 0); notes := notes || ('startups: ' || n || ', responses: ' || n2);
    select count(*) into n from public.checkpoints where enrollment_id <> ea;
    select count(*) into n2 from public.tenants;
    names := names || 'founder cannot read other checkpoints or any tenant record'::text; oks := oks || (n = 0 and n2 = 0); notes := notes || ('checkpoints: ' || n || ', tenants: ' || n2);
    select count(*) into n from public.scores;
    names := names || 'founder cannot see scores before submitting'::text; oks := oks || (n = 0); notes := notes || ('scores visible: ' || n);
    ok := false; begin
      insert into public.responses (checkpoint_id, question_id, option_id) values (cb, 'cus.pattern', 'answers_vary');
    exception when others then ok := true; s := sqlerrm; end;
    names := names || 'founder cannot answer on another startup''s checkpoint'::text; oks := oks || ok; notes := notes || coalesce(s, 'insert was allowed');
    ok := false; s := null; begin
      insert into public.scores (checkpoint_id, dimension, system_stage, confidence, rationale, framework_version)
      values (ca, 'PRD', 9, 'HIGH', 'self-awarded', '1');
    exception when others then ok := true; s := sqlerrm; end;
    names := names || 'founder cannot write a score'::text; oks := oks || ok; notes := notes || coalesce(s, 'insert was allowed');
    s := null; begin
      update public.evidence set review_status = 'accepted' where id = ev_a;
    exception when others then s := sqlerrm; end;
    perform set_config('role', 'none', true);
    select (review_status = 'pending') into ok from public.evidence where id = ev_a;
    names := names || 'founder cannot mark their own evidence accepted'::text; oks := oks || ok; notes := notes || coalesce(s, 'update matched no rows');
    perform set_config('role', 'authenticated', true);
    perform public.submit_checkpoint(ca, '1');
    select count(*) into n from public.scores;
    names := names || 'founder sees their scores after submitting'::text; oks := oks || (n = 1); notes := notes || ('scores visible: ' || n);
    ok := false; s := null; begin
      insert into public.responses (checkpoint_id, question_id, option_id) values (ca, 'cus.pattern', 'answers_vary');
    exception when others then ok := true; s := sqlerrm; end;
    names := names || 'founder cannot change answers after submitting'::text; oks := oks || ok; notes := notes || coalesce(s, 'insert was allowed');
    ok := false; s := null; begin
      perform public.reopen_checkpoint(ca);
    exception when others then ok := true; s := sqlerrm; end;
    names := names || 'founder cannot reopen a submitted checkpoint'::text; oks := oks || ok; notes := notes || coalesce(s, 'reopen was allowed');
    select count(*) into n from public.audit_log;
    names := names || 'founder cannot read the audit log'::text; oks := oks || (n = 0); notes := notes || ('rows visible: ' || n);

    -- Manager of P1 in tenant 1 -------------------------------------------
    perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
    select count(*) into n from public.startups;
    names := names || 'manager reads the startups in their assigned program'::text; oks := oks || (n = 2); notes := notes || ('startups visible: ' || n);
    select count(*) into n from public.startups where id = sc;
    select count(*) into n2 from public.programs where id = p1b;
    names := names || 'manager cannot read an unassigned program in the same tenant'::text; oks := oks || (n = 0 and n2 = 0); notes := notes || ('startups: ' || n || ', programs: ' || n2);
    select count(*) into n from (
      select id from public.tenants where id = t2 union all select id from public.programs where tenant_id = t2
      union all select id from public.startups where tenant_id = t2 union all select id from public.enrollments where tenant_id = t2
      union all select id from public.checkpoints where id = cd union all select id from public.responses where checkpoint_id = cd
      union all select id from public.scores where checkpoint_id = cd) x;
    names := names || 'manager cannot read anything in another tenant'::text; oks := oks || (n = 0); notes := notes || ('rows visible across 7 tables: ' || n);
    ok := false; s := null; begin
      insert into public.overrides (score_id, checkpoint_id, dimension, manager_stage, justification)
      values (score_a, ca, 'CUS', 3, 'too short');
    exception when others then ok := true; s := sqlerrm; end;
    names := names || 'override is refused without a 50-character justification'::text; oks := oks || ok; notes := notes || coalesce(s, 'insert was allowed');
    ok := true; s := null; begin
      insert into public.overrides (score_id, checkpoint_id, dimension, manager_stage, justification)
      values (score_a, ca, 'CUS', 3, 'Signed pilot agreement seen on the review call; raises Customer by one stage.');
    exception when others then ok := false; s := sqlerrm; end;
    select count(*) into n from public.scores where id = score_a and system_stage = 2;
    names := names || 'manager can override, and the system score is kept alongside'::text; oks := oks || (ok and n = 1); notes := notes || coalesce(s, 'override stored; system score unchanged');
    ok := false; s := null; begin
      insert into public.responses (checkpoint_id, question_id, option_id, entered_by_manager) values (cb, 'cus.pattern', 'answers_vary', false);
    exception when others then ok := true; s := sqlerrm; end;
    insert into public.responses (checkpoint_id, question_id, option_id, entered_by_manager) values (cb, 'cus.pattern', 'answers_vary', true);
    names := names || 'manager entries must be flagged as entered by manager'::text; oks := oks || ok; notes := notes || coalesce(s, 'unflagged insert was allowed');
    update public.programs set name = 'P1 renamed by its manager', sector_tags = '{agritech}' where id = p1;
    get diagnostics n = row_count;
    names := names || 'manager can update their own program''s details'::text; oks := oks || (n = 1); notes := notes || ('rows updated: ' || n);
    update public.programs set name = 'not theirs' where id in (p1b, p2);
    get diagnostics n = row_count;
    names := names || 'manager cannot update another program, in their tenant or another'::text; oks := oks || (n = 0); notes := notes || ('rows updated: ' || n);
    ok := false; s := null; begin
      insert into public.programs (tenant_id, name) values (t1, 'Made by a manager');
    exception when others then ok := true; s := sqlerrm; end;
    delete from public.programs where id = p1;
    get diagnostics n = row_count;
    names := names || 'manager cannot create or delete a program'::text; oks := oks || (ok and n = 0); notes := notes || (coalesce(s, 'insert was allowed') || '; rows deleted: ' || n);
    ok := false; s := null; begin
      update public.programs set tenant_id = t2 where id = p1;
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    names := names || 'manager cannot move their own program to another tenant'::text; oks := oks || ok; notes := notes || coalesce(s, 'tenant_id update was allowed');
    ok := false; s := null; begin
      update public.programs set status = 'archived' where id = p1;
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    names := names || 'manager cannot change their own program''s status'::text; oks := oks || ok; notes := notes || coalesce(s, 'status update was allowed');
    ok := false; s := null; begin
      perform public.admin_update_program(p1, '{"status":"archived"}'::jsonb);
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    select count(*) into n from public.programs where id = p1 and tenant_id = t1 and status = 'draft';
    names := names || 'manager cannot use the admin path; tenant and status are unchanged'::text; oks := oks || (ok and n = 1); notes := notes || (coalesce(s, 'admin path was allowed') || '; unchanged: ' || n);

    -- Manager in tenant 2 --------------------------------------------------
    perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
    ok := false; s := null; begin
      insert into public.overrides (score_id, checkpoint_id, dimension, manager_stage, justification)
      values (score_a, ca, 'CUS', 9, 'An override from a manager in a different tenant must never be accepted.');
    exception when others then ok := true; s := sqlerrm; end;
    select count(*) into n from public.startups where tenant_id = t1;
    names := names || 'manager in another tenant cannot read or override'::text; oks := oks || (ok and n = 0); notes := notes || coalesce(s, 'override was allowed');

    -- Tenant admin, Merstra admin, anonymous ------------------------------
    perform set_config('request.jwt.claims', json_build_object('sub', ta1, 'role', 'authenticated')::text, true);
    select count(*) into n from public.startups;
    select count(*) into n2 from public.audit_log where tenant_id is distinct from t1;
    names := names || 'tenant admin sees their whole tenant and nothing else'::text; oks := oks || (n = 3 and n2 = 0); notes := notes || ('startups: ' || n || ', foreign audit rows: ' || n2);
    select count(*) into n from public.audit_log where tenant_id = t1 and table_name = 'overrides';
    names := names || 'overrides are recorded in the audit log'::text; oks := oks || (n = 1); notes := notes || ('override audit rows: ' || n);
    ok := false; s := null; begin
      insert into public.programs (tenant_id, name) values (t1, 'Made by a customer admin');
    exception when others then ok := true; s := sqlerrm; end;
    names := names || 'customer admin cannot create a program'::text; oks := oks || ok; notes := notes || coalesce(s, 'insert was allowed');
    delete from public.programs where id = p1b;
    get diagnostics n = row_count;
    select count(*) into n2 from public.programs where id = p1b;
    names := names || 'customer admin cannot delete a program'::text; oks := oks || (n = 0 and n2 = 1); notes := notes || ('rows deleted: ' || n || ', still there: ' || n2);
    update public.programs set end_date = date '2030-12-31' where id = p1b;
    get diagnostics n = row_count;
    names := names || 'customer admin can still update their tenant''s programs'::text; oks := oks || (n = 1); notes := notes || ('rows updated: ' || n);
    ok := false; s := null; begin
      update public.programs set status = 'active' where id = p1b;
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    names := names || 'customer admin cannot change a program''s status'::text; oks := oks || ok; notes := notes || coalesce(s, 'status update was allowed');
    perform set_config('request.jwt.claims', json_build_object('sub', admin, 'role', 'authenticated')::text, true);
    select count(*) into n from public.tenants where id in (t1, t2);
    names := names || 'Merstra admin sees all tenants'::text; oks := oks || (n = 2); notes := notes || ('test tenants visible: ' || n);
    ok := true; s := null; pnew := null; begin
      insert into public.programs (tenant_id, name) values (t2, 'Made by the super admin') returning id into pnew;
    exception when others then ok := false; s := sqlerrm; end;
    names := names || 'super admin can create a program'::text; oks := oks || (ok and pnew is not null); notes := notes || coalesce(s, 'program created');
    delete from public.programs where id = pnew;
    get diagnostics n = row_count;
    names := names || 'super admin can delete a program'::text; oks := oks || (n = 1); notes := notes || ('rows deleted: ' || n);
    ok := false; s := null; begin
      update public.programs set status = 'active' where id = p1;
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    names := names || 'the column grant is not widened for the super admin'::text; oks := oks || ok; notes := notes || coalesce(s, 'direct status update was allowed');
    ok := true; s := null; begin
      perform public.admin_update_program(p1, '{"status":"active","end_date":"2031-06-30"}'::jsonb);
    exception when others then ok := false; s := sqlerrm; end;
    select count(*) into n from public.programs where id = p1 and status = 'active' and end_date = date '2031-06-30' and tenant_id = t1;
    names := names || 'super admin changes status through admin_update_program'::text; oks := oks || (ok and n = 1); notes := notes || coalesce(s, 'rows matching: ' || n);
    ok := false; s := null; begin
      perform public.admin_update_program(p1, '{"created_at":"2020-01-01"}'::jsonb);
    exception when invalid_parameter_value then ok := true; s := sqlerrm; end;
    names := names || 'admin_update_program refuses columns it does not handle'::text; oks := oks || ok; notes := notes || coalesce(s, 'unknown key was accepted');
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    perform set_config('role', 'anon', true);
    ok := false; s := null; begin
      select count(*) into n from public.tenants; ok := (n = 0); s := 'rows visible: ' || n;
    exception when others then ok := true; s := sqlerrm; end;
    names := names || 'signed-out visitors read nothing'::text; oks := oks || ok; notes := notes || s;
    ok := false; s := null; begin
      perform public.import_startups(p1, two_rows);
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    names := names || 'signed-out visitors cannot import startups'::text; oks := oks || ok; notes := notes || coalesce(s, 'import was allowed');

    -- Startup import and invite status (after the counts above, so they stay as they were) ----
    -- A held invitation for founder A, as an import with "Hold invites" on would leave it.
    perform set_config('role', 'none', true);
    insert into public.email_outbox (tenant_id, to_email, template, payload, status)
    select t1, p.email, 'invitation', jsonb_build_object('program_id', p1), 'held' from public.profiles p where p.id = fa;
    perform set_config('role', 'authenticated', true);

    perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
    ok := true; s := null; begin
      select count(*) into n from public.import_startups(p1, two_rows);
    exception when others then ok := false; s := sqlerrm; n := 0; end;
    perform set_config('role', 'none', true);
    select count(*) into n2 from public.startups st join public.enrollments e on e.startup_id = st.id
    where e.program_id = p1 and st.name like 'Imported %'
      and (st.name = 'Imported B' or (st.founded_year = 2021 and st.website = 'https://a.example.org'));
    perform set_config('role', 'authenticated', true);
    names := names || 'manager imports startups into their program, enrolled, with year and website'::text;
    oks := oks || (ok and n = 2 and n2 = 2); notes := notes || coalesce(s, 'returned: ' || n || ', enrolled in P1: ' || n2);
    ok := false; s := null; begin
      perform public.import_startups(p1, '[{"line":2,"name":"Good"},{"line":3,"name":" "}]'::jsonb);
    exception when invalid_parameter_value then ok := true; s := sqlerrm; end;
    perform set_config('role', 'none', true);
    select count(*) into n from public.startups where name = 'Good';
    perform set_config('role', 'authenticated', true);
    names := names || 'an import with a bad row creates nothing'::text; oks := oks || (ok and n = 0); notes := notes || (coalesce(s, 'import was allowed') || '; created: ' || n);
    ok := false; s := null; begin
      perform public.import_startups(p1, (select jsonb_agg(jsonb_build_object('line', i, 'name', 'S' || i)) from generate_series(1, 201) i));
    exception when invalid_parameter_value then ok := true; s := sqlerrm; end;
    names := names || 'an import is limited to 200 rows'::text; oks := oks || ok; notes := notes || coalesce(s, '201 rows were accepted');
    ok := false; s := null; begin
      perform public.import_startups(p1b, two_rows);
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    names := names || 'manager cannot import into an unassigned program in their tenant'::text; oks := oks || ok; notes := notes || coalesce(s, 'import was allowed');
    select count(*) into n from public.program_invites(p1) where user_id = fa and status = 'held';
    names := names || 'manager sees their founders'' held invitations'::text; oks := oks || (n = 1); notes := notes || ('held rows for founder A: ' || n);

    perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
    ok := false; s := null; begin
      perform public.import_startups(p1, two_rows);
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    names := names || 'another program''s manager cannot import'::text; oks := oks || ok; notes := notes || coalesce(s, 'import was allowed');
    ok := false; s := null; begin
      perform public.program_invites(p1);
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    names := names || 'another program''s manager cannot read its invitations'::text; oks := oks || ok; notes := notes || coalesce(s, 'read was allowed');

    perform set_config('request.jwt.claims', json_build_object('sub', fa, 'role', 'authenticated')::text, true);
    ok := false; s := null; begin
      perform public.import_startups(p1, two_rows);
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    names := names || 'a founder cannot import'::text; oks := oks || ok; notes := notes || coalesce(s, 'import was allowed');
    ok := false; s := null; begin
      perform public.program_invites(p1);
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    names := names || 'a founder cannot read the program''s invitations'::text; oks := oks || ok; notes := notes || coalesce(s, 'read was allowed');

    perform set_config('request.jwt.claims', json_build_object('sub', admin, 'role', 'authenticated')::text, true);
    ok := true; s := null; begin
      select count(*) into n from public.import_startups(p2, '[{"line":2,"name":"Imported by Merstra"}]'::jsonb);
    exception when others then ok := false; s := sqlerrm; n := 0; end;
    names := names || 'Merstra admin can import into any program'::text; oks := oks || (ok and n = 1); notes := notes || coalesce(s, 'returned: ' || n);

    -- Co-founders --------------------------------------------------------
    -- add_cofounder is called only by the pave function (service role), with the caller's id as
    -- _actor (20261222120000_security_fixes.sql). A signed-in founder cannot call it directly.
    perform set_config('request.jwt.claims', json_build_object('sub', fa, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    ok := false; s := null; begin
      perform public.add_cofounder(sa, fc, fa);
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    names := names || 'a signed-in founder cannot call add_cofounder directly, even for their own startup'::text;
    oks := oks || ok; notes := notes || coalesce(s, 'direct call was allowed');
    -- Founder A adds founder C to startup A, through the server.
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    perform set_config('role', 'service_role', true);
    ok := null; s := null; begin
      ok := public.add_cofounder(sa, fc, fa);
    exception when others then ok := false; s := sqlerrm; end;
    perform set_config('role', 'none', true);
    select count(*) into n from public.startup_members where startup_id = sa and user_id = fc;
    select count(*) into n2 from public.audit_log
    where table_name = 'startup_members' and action = 'add_cofounder' and actor = fa and row_id = fc::text
      and new_row -> 'ids' ->> 'startup_id' = sa::text;
    perform set_config('role', 'service_role', true);
    names := names || 'a founder can add a co-founder to their own startup, with an audit row'::text;
    oks := oks || (coalesce(ok, false) and n = 1 and n2 = 1); notes := notes || coalesce(s, 'added: ' || n || ', audit rows by founder A: ' || n2);
    ok := false; s := null; begin
      perform public.add_cofounder(sb, x1, fa);
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    names := names || 'a founder cannot add a co-founder to another startup'::text; oks := oks || ok; notes := notes || coalesce(s, 'add was allowed');
    ok := false; s := null; begin
      perform public.add_cofounder(sa, x1, null);
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    names := names || 'add_cofounder refuses a call without a caller'::text; oks := oks || ok; notes := notes || coalesce(s, 'add was allowed');
    perform public.add_cofounder(sa, x1, fa);
    perform public.add_cofounder(sa, x2, fa);
    perform public.add_cofounder(sa, x3, fa);
    ok := false; s := null; begin
      perform public.add_cofounder(sa, x4, fa);
    exception when check_violation then ok := true; s := sqlerrm; end;
    select public.add_cofounder(sa, fc, fa) into ok2;
    names := names || 'a sixth founder is refused; re-adding an existing one is not counted'::text;
    oks := oks || (ok and ok2 = false); notes := notes || coalesce(s, 'a sixth founder was added');
    perform set_config('role', 'none', true);
    ok := false; s := null; begin
      insert into public.startup_members (startup_id, user_id) values (sa, x4);
    exception when check_violation then ok := true; s := sqlerrm; end;
    select count(*) into n from public.startup_members where startup_id = sa;
    perform set_config('request.jwt.claims', json_build_object('sub', fa, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    names := names || 'the 5-founder cap also holds for a direct insert (invite and import paths)'::text;
    oks := oks || (ok and n = 5); notes := notes || (coalesce(s, 'insert was allowed') || '; founders: ' || n);

    -- The added founder sees startup A and nothing else.
    perform set_config('request.jwt.claims', json_build_object('sub', fc, 'role', 'authenticated')::text, true);
    select count(*) into n from public.startups;
    select count(*) into n2 from public.startups where id <> sa;
    names := names || 'the added founder sees that startup and no other'::text; oks := oks || (n = 1 and n2 = 0); notes := notes || ('startups visible: ' || n || ', others: ' || n2);
    select count(*) into n from public.startup_founders(sa);
    select count(*) into n2 from public.startup_founders(sa) where status = 'invited';
    names := names || 'a founder lists their startup''s founders with a status'::text; oks := oks || (n = 5 and n2 = 5); notes := notes || ('founders: ' || n || ', invited: ' || n2);
    ok := false; s := null; begin
      perform public.startup_founders(sb);
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    names := names || 'a founder cannot list another startup''s founders'::text; oks := oks || ok; notes := notes || coalesce(s, 'read was allowed');

    -- Manager of the program can add (through the server); a manager of another program cannot;
    -- nor can anyone signed out.
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    perform set_config('role', 'service_role', true);
    ok := true; s := null; begin
      perform public.add_cofounder(sb, x4, m1);
    exception when others then ok := false; s := sqlerrm; end;
    names := names || 'the program''s manager can add a co-founder'::text; oks := oks || ok; notes := notes || coalesce(s, 'added');
    ok := false; s := null; begin
      perform public.add_cofounder(sb, x1, m2);
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    ok2 := false; begin
      perform public.startup_founders(sb);
    exception when insufficient_privilege then ok2 := true; end;
    names := names || 'another tenant''s manager cannot add or list founders'::text; oks := oks || (ok and ok2); notes := notes || coalesce(s, 'add was allowed');
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    perform set_config('role', 'anon', true);
    ok := false; s := null; begin
      perform public.add_cofounder(sa, x4, fa);
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    names := names || 'signed-out visitors cannot add a co-founder'::text; oks := oks || ok; notes := notes || coalesce(s, 'add was allowed');

    -- Audit events (PR8) --------------------------------------------------
    perform set_config('role', 'none', true);
    insert into public.startups (tenant_id, name) values (t1, 'To delete') returning id into se;
    perform set_config('role', 'authenticated', true);

    perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
    perform public.export_startup(sa);
    perform public.log_export('cohort_csv', p1);
    ok := false; s := null; begin
      perform public.log_export('cohort_csv', p2);
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    perform set_config('request.jwt.claims', json_build_object('sub', ta1, 'role', 'authenticated')::text, true);
    perform public.delete_startup(se);
    perform set_config('role', 'none', true);
    select count(*) into n from public.audit_log where action = 'export_startup' and actor = m1 and row_id = sa::text and tenant_id = t1;
    names := names || 'a startup data export is recorded with the caller'::text; oks := oks || (n = 1); notes := notes || ('rows: ' || n);
    select count(*) into n from public.audit_log where action = 'export_cohort_csv' and actor = m1 and row_id = p1::text;
    names := names || 'a cohort CSV export is recorded; another tenant''s program is refused'::text; oks := oks || (n = 1 and ok); notes := notes || (coalesce(s, 'foreign export allowed') || '; rows: ' || n);
    select count(*) into n from public.audit_log where action = 'delete_startup' and actor = ta1 and row_id = se::text and tenant_id = t1;
    names := names || 'deleting a startup is recorded as delete_startup with the caller'::text; oks := oks || (n = 1); notes := notes || ('rows: ' || n);

    -- Invitations are recorded by the pave function through record_audit_event (service role only).
    perform set_config('role', 'authenticated', true);
    ok := false; s := null; begin
      perform public.record_audit_event(m1, 'invite_founder_sent', 'profiles', fc, t1);
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    perform set_config('role', 'service_role', true);
    perform public.record_audit_event(m1, 'invite_founder_sent', 'profiles', fc, t1);
    ok2 := false; begin
      perform public.record_audit_event(m1, 'anything at all', 'profiles', fc, t1);
    exception when invalid_parameter_value then ok2 := true; end;
    perform set_config('role', 'none', true);
    select count(*) into n from public.audit_log where action = 'invite_founder_sent' and actor = m1 and row_id = fc::text and new_row is null;
    names := names || 'an invitation is recorded by user id; only the server can record it'::text; oks := oks || (ok and ok2 and n = 1); notes := notes || (coalesce(s, 'a signed-in user could record it') || '; rows: ' || n);

    -- The trigger now keeps ids and changed column names, never copied values.
    update public.checkpoint_windows set is_open = false where program_id = p1 and type = 'benchmark';
    select count(*) into n from public.audit_log
    where table_name = 'checkpoint_windows' and action = 'UPDATE' and old_row is null
      and new_row -> 'columns' = '["is_open"]'::jsonb and new_row -> 'ids' ->> 'program_id' = p1::text
      and not (new_row ? 'is_open');
    select count(*) into n2 from public.audit_log
    where table_name = 'overrides' and (old_row is not null or new_row ? 'justification' or new_row::text like '%Signed pilot%');
    names := names || 'audit rows hold ids and changed column names only, no values or free text'::text; oks := oks || (n = 1 and n2 = 0); notes := notes || ('window rows: ' || n || ', override rows with text: ' || n2);
    insert into public.platform_admins (user_id) values (ta1);
    delete from public.platform_admins where user_id = ta1;
    select count(*) into n from public.audit_log where table_name = 'platform_admins' and row_id = ta1::text;
    insert into public.consents (user_id, version) values (fb, 'test');
    delete from public.consents where user_id = fb;
    select count(*) into n2 from public.audit_log where table_name = 'consents' and action = 'DELETE' and row_id = fb::text;
    names := names || 'Merstra admin grants and consent removals are recorded'::text; oks := oks || (n = 2 and n2 = 1); notes := notes || ('admin rows: ' || n || ', consent deletes: ' || n2);

    -- Admin access log (PR7) -----------------------------------------------
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', admin, 'role', 'authenticated')::text, true);
    ok := true; s := null; begin
      log_id := public.open_startup_as_admin(sa, 'data_quality', null);
    exception when others then ok := false; s := sqlerrm; end;
    select count(*) into n from public.admin_access_log where id = log_id and admin_user_id = admin and startup_id = sa and tenant_id = t1 and reason_code = 'data_quality';
    names := names || 'open_startup_as_admin writes a row with the caller as the admin'::text; oks := oks || (ok and n = 1); notes := notes || coalesce(s, 'rows: ' || n);
    ok := false; begin
      perform public.open_startup_as_admin(sa, 'other', '  ');
    exception when invalid_parameter_value then ok := true; end;
    ok2 := false; begin
      perform public.open_startup_as_admin(sa, 'other', repeat('x', 141));
    exception when invalid_parameter_value then ok2 := true; end;
    n := 0; begin
      perform public.open_startup_as_admin(sa, 'curiosity', null);
    exception when invalid_parameter_value then n := 1; end;
    names := names || 'reason rules: other needs a note, notes stop at 140, unknown codes are refused'::text; oks := oks || (ok and ok2 and n = 1); notes := notes || 'reason checks'::text;
    ok := false; begin
      update public.admin_access_log set note = 'changed' where id = log_id;
    exception when insufficient_privilege then ok := true; end;
    ok2 := false; begin
      delete from public.admin_access_log where id = log_id;
    exception when insufficient_privilege then ok2 := true; end;
    perform set_config('role', 'none', true);
    n := 0; begin
      update public.admin_access_log set note = 'changed' where id = log_id;
    exception when insufficient_privilege then n := n + 1; end;
    begin
      delete from public.admin_access_log where id = log_id;
    exception when insufficient_privilege then n := n + 1; end;
    select count(*) into n2 from public.admin_access_log where id = log_id and note is null;
    perform set_config('role', 'authenticated', true);
    names := names || 'the access log cannot be updated or deleted, even with full privileges'::text; oks := oks || (ok and ok2 and n = 2 and n2 = 1); notes := notes || ('blocked as owner: ' || n || ', row intact: ' || n2);
    n := 0;
    for loop_n in 1..3 loop
      perform set_config('request.jwt.claims', json_build_object('sub', (array[fa, m1, ta1])[loop_n], 'role', 'authenticated')::text, true);
      select count(*) into n2 from public.admin_access_log;
      begin
        perform public.open_startup_as_admin(sa, 'support_request', null);
      exception when insufficient_privilege then n2 := n2 + 100; end;
      n := n + n2;
    end loop;
    names := names || 'founders, managers and customer admins cannot read the access log or call the function'::text; oks := oks || (n = 300); notes := notes || ('score (300 = all refused, nothing read): ' || n);
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    perform set_config('role', 'anon', true);
    ok := false; begin
      perform public.open_startup_as_admin(sa, 'support_request', null);
    exception when insufficient_privilege then ok := true; end;
    names := names || 'signed-out visitors cannot call open_startup_as_admin'::text; oks := oks || ok; notes := notes || 'anon'::text;

    -- Stored profiles are never lost (docs/version-retention-spec.md section 3) ---------
    -- Manager m1 generates startup A's profile as the app does: the file, then the row with its version.
    rep_path := p1 || '/' || ea || '/VPP-2026-RLSA01.pdf';
    perform set_config('role', 'none', true);
    insert into storage.objects (bucket_id, name) values ('reports', rep_path);
    -- Supabase's storage API sets this before it deletes; set here so a refusal below comes from the
    -- delete policy, not from the guard against direct deletes.
    perform set_config('storage.allow_delete_query', 'true', true);
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
    ok := true; s := null; begin
      insert into public.reports (code, kind, program_id, enrollment_id, checkpoint_type, storage_path, file_name, framework_version)
      values ('VPP-2026-RLSA01', 'startup', p1, ea, 'benchmark', rep_path, 'VPP A Benchmark VPP-2026-RLSA01.pdf', '1.1')
      returning id into rep_id;
    exception when others then ok := false; s := sqlerrm; end;
    select count(*) into n from public.reports where id = rep_id and framework_version = '1.1';
    ok2 := false; begin
      insert into public.reports (code, kind, program_id, enrollment_id, checkpoint_type, storage_path, file_name)
      values ('VPP-2026-RLSA02', 'startup', p1, ea, 'benchmark', p1 || '/' || ea || '/VPP-2026-RLSA02.pdf', 'no version.pdf');
    exception when not_null_violation then ok2 := true; end;
    n2 := 0; begin
      insert into public.reports (code, kind, program_id, enrollment_id, checkpoint_type, storage_path, file_name, framework_version)
      values ('VPP-2026-RLSA03', 'startup', p1, ea, 'benchmark', p1 || '/' || ea || '/VPP-2026-RLSA03.pdf', 'bad version.pdf', 'v1.1');
    exception when check_violation then n2 := 1; end;
    names := names || 'a generated profile stores its framework version; a row without one is refused'::text;
    oks := oks || (ok and n = 1 and ok2 and n2 = 1); notes := notes || coalesce(s, 'stored with 1.1: ' || n || ', no version refused: ' || ok2 || ', bad version refused: ' || n2);

    -- The program's manager and the tenant's customer admin try to delete the row, then the file.
    perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
    s := null; n := null; n2 := null; begin
      delete from public.reports where id = rep_id;
      get diagnostics n = row_count;
      delete from storage.objects where bucket_id = 'reports' and name = rep_path;
      get diagnostics n2 = row_count;
    exception when others then s := sqlerrm; end;
    perform set_config('role', 'none', true);
    select (select count(*) from public.reports where id = rep_id) + (select count(*) from storage.objects where bucket_id = 'reports' and name = rep_path) into loop_n;
    perform set_config('role', 'authenticated', true);
    names := names || 'a manager cannot delete a stored profile row or its file'::text;
    oks := oks || (s is null and n = 0 and n2 = 0 and loop_n = 2); notes := notes || coalesce(s, 'rows deleted: ' || n || ', files deleted: ' || n2 || ', still stored: ' || loop_n);

    perform set_config('request.jwt.claims', json_build_object('sub', ta1, 'role', 'authenticated')::text, true);
    s := null; n := null; n2 := null; begin
      delete from public.reports where id = rep_id;
      get diagnostics n = row_count;
      delete from storage.objects where bucket_id = 'reports' and name = rep_path;
      get diagnostics n2 = row_count;
    exception when others then s := sqlerrm; end;
    perform set_config('role', 'none', true);
    select (select count(*) from public.reports where id = rep_id) + (select count(*) from storage.objects where bucket_id = 'reports' and name = rep_path) into loop_n;
    perform set_config('role', 'authenticated', true);
    names := names || 'a customer admin cannot delete a stored profile row or its file'::text;
    oks := oks || (s is null and n = 0 and n2 = 0 and loop_n = 2); notes := notes || coalesce(s, 'rows deleted: ' || n || ', files deleted: ' || n2 || ', still stored: ' || loop_n);

    -- Nobody can delete a program, an enrollment or a startup that has stored profiles. A delete that
    -- is not refused raises NOT_REFUSED, which rolls it back so the fixtures below stay intact.
    perform set_config('request.jwt.claims', json_build_object('sub', admin, 'role', 'authenticated')::text, true);
    ok := false; s := null; begin
      delete from public.programs where id = p1;
      raise exception 'NOT_REFUSED';
    exception when restrict_violation then ok := true; s := sqlerrm;
              when others then s := sqlerrm; end;
    select count(*) into n from public.programs where id = p1;
    names := names || 'deleting a program with stored profiles is refused, even for the Merstra admin'::text;
    oks := oks || (ok and n = 1 and s like '%stored profile%'); notes := notes || coalesce(s, 'no message');
    perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
    ok := false; s := null; begin
      delete from public.enrollments where id = ea;
      raise exception 'NOT_REFUSED';
    exception when restrict_violation then ok := true; s := sqlerrm;
              when others then s := sqlerrm; end;
    perform set_config('request.jwt.claims', json_build_object('sub', ta1, 'role', 'authenticated')::text, true);
    ok2 := false; begin
      perform public.delete_startup(sa);
      raise exception 'NOT_REFUSED';
    exception when restrict_violation then ok2 := true;
              when others then null; end;
    select count(*) into n from public.enrollments where id = ea;
    names := names || 'deleting an enrollment, or its startup, with stored profiles is refused'::text;
    oks := oks || (ok and ok2 and n = 1 and s like '%stored profile%'); notes := notes || (coalesce(s, 'no message') || '; startup delete refused: ' || ok2);

    -- The Merstra admin deletes the file and the row.
    perform set_config('request.jwt.claims', json_build_object('sub', admin, 'role', 'authenticated')::text, true);
    s := null; n := null; n2 := null; begin
      delete from storage.objects where bucket_id = 'reports' and name = rep_path;
      get diagnostics n2 = row_count;
      delete from public.reports where id = rep_id;
      get diagnostics n = row_count;
    exception when others then s := sqlerrm; end;
    names := names || 'a Merstra admin can delete a stored profile row and its file'::text;
    oks := oks || (s is null and n = 1 and n2 = 1); notes := notes || coalesce(s, 'rows deleted: ' || n || ', files deleted: ' || n2);
    perform set_config('storage.allow_delete_query', '', true);

    -- Checkpoint setup (CLAUDE.md "Checkpoints"; migration 20261217120000_checkpoint_setup) -------
    -- Startup A's Midline gets an answer, evidence and a score, and P1's Midline window is open, so
    -- switching Midline off can be shown to delete nothing and to close the window.
    perform set_config('role', 'none', true);
    select id into cm from public.checkpoints where enrollment_id = ea and type = 'midline';
    insert into public.responses (checkpoint_id, question_id, option_id, entered_by) values (cm, 'cus.segment_clarity', 'own_belief', fa);
    insert into public.evidence (checkpoint_id, kind, url, evidence_type, dimension, uploaded_by)
    values (cm, 'link', 'https://example.org/midline', 'conversation_notes', 'CUS', fa);
    insert into public.scores (checkpoint_id, dimension, system_stage, confidence, rationale, framework_version)
    values (cm, 'CUS', 2, 'MEDIUM', 'test', '1');
    insert into public.checkpoint_windows (program_id, type, is_open) values (p1, 'midline', true)
    on conflict (program_id, type) do update set is_open = true;
    select (select count(*) from public.responses where checkpoint_id = cm) || '/' || (select count(*) from public.evidence where checkpoint_id = cm)
           || '/' || (select count(*) from public.scores where checkpoint_id = cm) into counts;
    perform set_config('role', 'authenticated', true);

    -- 1 and 7. The program's manager switches Midline and Endline off, then on again.
    perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
    ok := true; s := null; begin
      perform public.set_checkpoint_setup(p1, 'evaluation');
    exception when others then ok := false; s := sqlerrm; end;
    perform set_config('role', 'none', true);
    select count(*) into n from public.programs where id = p1 and checkpoint_setup = 'evaluation';
    select (select count(*) from public.responses where checkpoint_id = cm) || '/' || (select count(*) from public.evidence where checkpoint_id = cm)
           || '/' || (select count(*) from public.scores where checkpoint_id = cm) into counts2;
    select count(*) into n2 from public.checkpoint_windows where program_id = p1 and type = 'midline' and is_open;
    ok2 := not public.checkpoint_enabled(cm);
    perform set_config('role', 'authenticated', true);
    names := names || 'switching Midline off keeps its answers, evidence and scores, and closes its window'::text;
    oks := oks || (ok and n = 1 and counts2 = counts and n2 = 0 and ok2);
    notes := notes || coalesce(s, 'answers/evidence/scores before ' || counts || ', after ' || counts2 || '; open windows: ' || n2 || '; switched off: ' || ok2);
    ok2 := true; s := null; begin
      perform public.set_checkpoint_setup(p1, 'full');
    exception when others then ok2 := false; s := sqlerrm; end;
    perform set_config('role', 'none', true);
    select count(*) into n2 from public.programs where id = p1 and checkpoint_setup = 'full';
    select (select count(*) from public.responses where checkpoint_id = cm) || '/' || (select count(*) from public.evidence where checkpoint_id = cm)
           || '/' || (select count(*) from public.scores where checkpoint_id = cm) into counts2;
    perform set_config('role', 'authenticated', true);
    names := names || 'a program''s manager switches Midline and Endline off and on through set_checkpoint_setup'::text;
    oks := oks || (ok and n = 1 and ok2 and n2 = 1); notes := notes || coalesce(s, 'evaluation set: ' || n || ', full set: ' || n2);
    names := names || 'switching Midline back on shows the same answers, evidence and scores again'::text;
    oks := oks || (counts2 = counts and public.checkpoint_enabled(cm)); notes := notes || ('before ' || counts || ', after ' || counts2 || ', switched on: ' || public.checkpoint_enabled(cm));

    -- The change is recorded by the programs audit trigger: the caller and the column name, not the values.
    perform set_config('role', 'none', true);
    select count(*) into n from public.audit_log
    where table_name = 'programs' and action = 'UPDATE' and actor = m1 and row_id = p1::text and new_row -> 'columns' ? 'checkpoint_setup';
    perform set_config('role', 'authenticated', true);
    names := names || 'each setup change is in the audit log with the caller'::text; oks := oks || (n = 2); notes := notes || ('rows: ' || n);

    -- 2. The tenant's customer admin.
    perform set_config('request.jwt.claims', json_build_object('sub', ta1, 'role', 'authenticated')::text, true);
    ok := true; s := null; begin
      perform public.set_checkpoint_setup(p1, 'benchmark_endline');
      select count(*) into n from public.programs where id = p1 and checkpoint_setup = 'benchmark_endline';
      perform public.set_checkpoint_setup(p1, 'full');
      select count(*) into n2 from public.programs where id = p1 and checkpoint_setup = 'full';
    exception when others then ok := false; s := sqlerrm; end;
    names := names || 'the tenant''s customer admin can switch Midline off and on'::text; oks := oks || (ok and n = 1 and n2 = 1); notes := notes || coalesce(s, 'benchmark_endline set: ' || n || ', full set: ' || n2);

    -- 3. Managers of other programs, in the same tenant and in another.
    perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
    ok := false; s := null; begin
      perform public.set_checkpoint_setup(p1b, 'evaluation');
    exception when others then ok := true; s := sqlerrm; end;
    perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
    ok2 := false; begin
      perform public.set_checkpoint_setup(p1, 'evaluation');
    exception when others then ok2 := true; end;
    perform set_config('role', 'none', true);
    select count(*) into n from public.programs where id in (p1, p1b) and checkpoint_setup = 'full';
    perform set_config('role', 'authenticated', true);
    names := names || 'a manager of another program, same tenant or another, cannot change the setup'::text;
    oks := oks || (ok and ok2 and n = 2); notes := notes || (coalesce(s, 'same-tenant change allowed') || '; other tenant refused: ' || ok2 || '; unchanged: ' || n);

    -- 4. A founder and a signed-out visitor.
    perform set_config('request.jwt.claims', json_build_object('sub', fa, 'role', 'authenticated')::text, true);
    ok := false; s := null; begin
      perform public.set_checkpoint_setup(p1, 'evaluation');
    exception when others then ok := true; s := sqlerrm; end;
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    perform set_config('role', 'anon', true);
    ok2 := false; begin
      perform public.set_checkpoint_setup(p1, 'evaluation');
    exception when insufficient_privilege then ok2 := true; end;
    perform set_config('role', 'none', true);
    select count(*) into n from public.programs where id = p1 and checkpoint_setup = 'full';
    perform set_config('role', 'authenticated', true);
    names := names || 'a founder and a signed-out visitor cannot change the setup'::text;
    oks := oks || (ok and ok2 and n = 1); notes := notes || (coalesce(s, 'founder change allowed') || '; signed out refused: ' || ok2 || '; unchanged: ' || n);

    -- 5. A direct update is refused by the column grant, even with the function's switch set by hand.
    perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
    ok := false; s := null; begin
      perform set_config('pave.setup_change', 'on', true);
      update public.programs set checkpoint_setup = 'evaluation' where id = p1;
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    perform set_config('pave.setup_change', 'off', true);
    perform set_config('request.jwt.claims', json_build_object('sub', ta1, 'role', 'authenticated')::text, true);
    ok2 := false; begin
      update public.programs set checkpoint_setup = 'evaluation' where id = p1;
    exception when insufficient_privilege then ok2 := true; end;
    perform set_config('role', 'none', true);
    select count(*) into n from public.programs where id = p1 and checkpoint_setup = 'full';
    perform set_config('role', 'authenticated', true);
    names := names || 'a manager or customer admin cannot update checkpoint_setup directly'::text;
    oks := oks || (ok and ok2 and n = 1); notes := notes || (coalesce(s, 'manager update allowed') || '; customer admin refused: ' || ok2 || '; unchanged: ' || n);

    -- 6. Unknown values are refused; no allowed value switches the Benchmark off.
    perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
    n2 := 0;
    foreach s in array array['none', 'midline_endline', 'endline', 'Full', ''] loop
      begin
        perform public.set_checkpoint_setup(p1, s);
      exception when others then n2 := n2 + 1; end;
    end loop;
    begin
      perform public.set_checkpoint_setup(p1, null);
    exception when others then n2 := n2 + 1; end;
    perform set_config('role', 'none', true);
    select count(*) into n from public.programs where id = p1 and checkpoint_setup = 'full';
    -- With full privileges and past the guard trigger, the column's own check still refuses it.
    ok := false; begin
      perform set_config('pave.setup_change', 'on', true);
      update public.programs set checkpoint_setup = 'endline_only' where id = p1;
    exception when check_violation then ok := true; end;
    perform set_config('pave.setup_change', 'off', true);
    ok2 := public.checkpoint_type_enabled('evaluation', 'benchmark') and public.checkpoint_type_enabled('benchmark_endline', 'benchmark')
           and public.checkpoint_type_enabled('full', 'benchmark') and not public.checkpoint_type_enabled('evaluation', 'midline')
           and not public.checkpoint_type_enabled('evaluation', 'endline') and not public.checkpoint_type_enabled('benchmark_endline', 'midline');
    perform set_config('role', 'authenticated', true);
    names := names || 'unknown setups are refused and every setup keeps the Benchmark on'::text;
    oks := oks || (n2 = 6 and n = 1 and ok and ok2); notes := notes || ('refused: ' || n2 || ' of 6; unchanged: ' || n || '; column check: ' || ok || '; benchmark always on: ' || ok2);

    -- 8. The Merstra admin: set_checkpoint_setup allows only the program's managers and the tenant's
    -- customer admins (manages_program), and admin_update_program does not take checkpoint_setup.
    perform set_config('request.jwt.claims', json_build_object('sub', admin, 'role', 'authenticated')::text, true);
    ok := false; s := null; begin
      perform public.set_checkpoint_setup(p1, 'evaluation');
    exception when others then ok := true; s := sqlerrm; end;
    ok2 := false; begin
      perform public.admin_update_program(p1, '{"checkpoint_setup":"evaluation"}'::jsonb);
    exception when invalid_parameter_value then ok2 := true; end;
    perform set_config('role', 'none', true);
    select count(*) into n from public.programs where id = p1 and checkpoint_setup = 'full';
    perform set_config('role', 'authenticated', true);
    names := names || 'the Merstra admin cannot change the setup (only managers and customer admins can)'::text;
    oks := oks || (ok and ok2 and n = 1); notes := notes || (coalesce(s, 'set_checkpoint_setup allowed') || '; admin_update_program refused: ' || ok2 || '; unchanged: ' || n);
    s := null;

    -- Score checks (migration 20261219120000_score_checks) ------------------------------------
    -- Startup A's Benchmark (ca) is submitted; startup B's (cb) is not. Both are in P1, managed by m1.
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
    ok := true; s := null; begin
      select count(*) into n from public.record_scores(jsonb_build_array(jsonb_build_object(
        'checkpoint_id', ca, 'dimension', 'PRD', 'system_stage', 2, 'confidence', 'LOW', 'rationale', 'Score checks: a good row.',
        'anchor_stage', null, 'evidence_used', '[]'::jsonb, 'evidence_missing', '["Design document"]'::jsonb, 'framework_version', '1.1')));
    exception when others then ok := false; s := sqlerrm; end;
    names := names || 'record_scores stores a good row for a submitted checkpoint'::text; oks := oks || (ok and n = 1); notes := notes || coalesce(s, 'rows returned: ' || n);

    ok := false; s := null; begin
      perform public.record_scores(jsonb_build_array(jsonb_build_object(
        'checkpoint_id', cb, 'dimension', 'PRD', 'system_stage', 2, 'confidence', 'LOW', 'rationale', 'Score checks: not submitted.',
        'anchor_stage', null, 'evidence_used', '[]'::jsonb, 'evidence_missing', '[]'::jsonb, 'framework_version', '1.1')));
      raise exception 'NOT_REFUSED';
    exception when others then ok := (sqlerrm <> 'NOT_REFUSED'); s := sqlerrm; end;
    perform set_config('role', 'none', true);
    select count(*) into n from public.scores where checkpoint_id = cb and dimension = 'PRD';
    perform set_config('role', 'authenticated', true);
    names := names || 'record_scores refuses a checkpoint that is not submitted'::text; oks := oks || (ok and n = 0); notes := notes || (coalesce(s, 'no message') || '; stored: ' || n);

    -- Each bad row differs from the latest PRD row, so without the checks it would be stored.
    n := 0; counts := '';
    foreach s in array array['rationale', 'version', 'used', 'missing'] loop
      begin
        perform public.record_scores(jsonb_build_array(jsonb_build_object(
          'checkpoint_id', ca, 'dimension', 'PRD', 'system_stage', 3, 'confidence', 'LOW',
          'rationale', case when s = 'rationale' then '   ' else 'Score checks: bad ' || s || '.' end,
          'anchor_stage', null,
          'evidence_used', case when s = 'used' then '{"id":"e1"}'::jsonb else '[]'::jsonb end,
          'evidence_missing', case when s = 'missing' then '"Design document"'::jsonb else '[]'::jsonb end,
          'framework_version', case when s = 'version' then 'v1.1' else '1.1' end)));
        counts := counts || s || ' stored; ';
      exception when check_violation then n := n + 1; end;
    end loop;
    perform set_config('role', 'none', true);
    select count(*) into n2 from public.scores where checkpoint_id = ca and dimension = 'PRD' and system_stage = 3;
    perform set_config('role', 'authenticated', true);
    names := names || 'record_scores refuses an empty rationale, a bad version and evidence lists that are not arrays'::text;
    oks := oks || (n = 4 and n2 = 0); notes := notes || ('refused: ' || n || ' of 4; ' || counts || 'stored: ' || n2);

    -- The same rules hold for a direct insert with full privileges.
    perform set_config('role', 'none', true);
    n := 0;
    begin
      insert into public.scores (checkpoint_id, dimension, system_stage, confidence, rationale, framework_version) values (ca, 'BIZ', 2, 'LOW', '', '1');
    exception when check_violation then n := n + 1; end;
    begin
      insert into public.scores (checkpoint_id, dimension, system_stage, confidence, rationale, framework_version) values (ca, 'BIZ', 2, 'LOW', 'test', '');
    exception when check_violation then n := n + 1; end;
    begin
      insert into public.scores (checkpoint_id, dimension, system_stage, confidence, rationale, framework_version, evidence_used) values (ca, 'BIZ', 2, 'LOW', 'test', '1', '{}');
    exception when check_violation then n := n + 1; end;
    begin
      insert into public.scores (checkpoint_id, dimension, system_stage, confidence, rationale, framework_version, evidence_missing) values (ca, 'BIZ', 2, 'LOW', 'test', '1', 'null');
    exception when check_violation then n := n + 1; end;
    select count(*) into n2 from public.scores where checkpoint_id = ca and dimension = 'BIZ';
    perform set_config('role', 'authenticated', true);
    names := names || 'a direct insert of a bad score row is refused even with full privileges'::text;
    oks := oks || (n = 4 and n2 = 0); notes := notes || ('refused: ' || n || ' of 4; stored: ' || n2);
    s := null;

    -- Reminders at 7 days, 3 days and overdue (migration 20261220120000_reminders_7_3_overdue) -------
    -- P1's Benchmark window: startup B (cb) has not submitted; startup A (ca) has.
    -- Startup B has more than one founder by now (fb from the fixtures, x4 added by the program's
    -- manager in the co-founder tests), so every count is checked against nf, B's founders with an
    -- email, and nd, the distinct addresses among the rows: one reminder of a kind per founder.
    -- Each step counts only this fixture's outbox rows, by the checkpoint id in the dedupe key.
    perform set_config('role', 'none', true);
    select count(*) into nf from public.startup_members sm join public.profiles p on p.id = sm.user_id
    where sm.startup_id = sb and p.email is not null;

    -- 6 days before the due date: one 7-day reminder, and a second run adds nothing.
    update public.checkpoint_windows set is_open = true, due_date = current_date + 6 where program_id = p1 and type = 'benchmark';
    perform public.queue_due_reminders();
    perform public.queue_due_reminders();
    select count(*) into n from public.email_outbox
    where position(cb::text in dedupe_key) > 0 and payload ->> 'kind' = 'due_in_7' and payload ->> 'due_date' = (current_date + 6)::text
      and template = 'reminder' and to_email = (select email from public.profiles where id = fb);
    select count(*), count(distinct to_email) into n2, nd from public.email_outbox where position(cb::text in dedupe_key) > 0;
    names := names || 'reminders: 7 days before, exactly one 7-day reminder per founder, none added by a second run'::text;
    oks := oks || (nf >= 1 and n = 1 and n2 = nf and nd = nf);
    notes := notes || ('founders of B: ' || nf || ', 7-day rows for founder B: ' || n || ', all rows for B: ' || n2 || ', distinct addresses: ' || nd);

    -- 2 days before: one 3-day reminder; no 7-day reminder for this date, since the 3-day one applies.
    update public.checkpoint_windows set due_date = current_date + 2 where program_id = p1 and type = 'benchmark';
    perform public.queue_due_reminders();
    perform public.queue_due_reminders();
    select count(*) filter (where payload ->> 'kind' = 'due_in_3'), count(*) filter (where payload ->> 'kind' = 'due_in_7'),
           count(distinct to_email) filter (where payload ->> 'kind' = 'due_in_3')
    into n, n2, nd from public.email_outbox
    where position(cb::text in dedupe_key) > 0 and payload ->> 'due_date' = (current_date + 2)::text;
    names := names || 'reminders: 3 days before, exactly one 3-day reminder and no 7-day one, none added by a second run'::text;
    oks := oks || (nf >= 1 and n = nf and nd = nf and n2 = 0);
    notes := notes || ('founders of B: ' || nf || ', 3-day rows: ' || n || ', distinct addresses: ' || nd || ', 7-day rows for that date: ' || n2);

    -- On the due date itself (a new date, so new reminders may go): a 3-day reminder, not an overdue one.
    update public.checkpoint_windows set due_date = current_date where program_id = p1 and type = 'benchmark';
    perform public.queue_due_reminders();
    select count(*) filter (where payload ->> 'kind' = 'due_in_3'), count(*) filter (where payload ->> 'kind' <> 'due_in_3'),
           count(distinct to_email) filter (where payload ->> 'kind' = 'due_in_3')
    into n, n2, nd from public.email_outbox
    where position(cb::text in dedupe_key) > 0 and payload ->> 'due_date' = current_date::text;
    names := names || 'reminders: on the due date the reminder is a 3-day one, not overdue'::text;
    oks := oks || (nf >= 1 and n = nf and nd = nf and n2 = 0);
    notes := notes || ('founders of B: ' || nf || ', 3-day rows: ' || n || ', distinct addresses: ' || nd || ', other kinds: ' || n2);

    -- After the due date: exactly one overdue reminder, however often the job runs.
    update public.checkpoint_windows set due_date = current_date - 1 where program_id = p1 and type = 'benchmark';
    perform public.queue_due_reminders();
    perform public.queue_due_reminders();
    perform public.queue_due_reminders();
    select count(*) filter (where payload ->> 'kind' = 'overdue'), count(*) filter (where payload ->> 'kind' <> 'overdue'),
           count(distinct to_email) filter (where payload ->> 'kind' = 'overdue')
    into n, n2, nd from public.email_outbox
    where position(cb::text in dedupe_key) > 0 and payload ->> 'due_date' = (current_date - 1)::text;
    names := names || 'reminders: an overdue window gets exactly one overdue reminder per founder'::text;
    oks := oks || (nf >= 1 and n = nf and nd = nf and n2 = 0);
    notes := notes || ('founders of B: ' || nf || ', overdue rows: ' || n || ', distinct addresses: ' || nd || ', other kinds for that date: ' || n2);

    -- No due date: nothing.
    select count(*) into n2 from public.email_outbox where position(cb::text in dedupe_key) > 0;
    update public.checkpoint_windows set due_date = null where program_id = p1 and type = 'benchmark';
    perform public.queue_due_reminders();
    select count(*) into n from public.email_outbox where position(cb::text in dedupe_key) > 0;
    names := names || 'reminders: a window with no due date gets none'::text;
    oks := oks || (n = n2); notes := notes || ('rows before ' || n2 || ', after ' || n);

    -- Startup A submitted its Benchmark before any of this: it never got a reminder.
    select count(*) into n from public.email_outbox where position(ca::text in dedupe_key) > 0;
    names := names || 'reminders: a startup that has submitted gets none'::text;
    oks := oks || (n = 0); notes := notes || ('rows for A: ' || n);

    -- Startup B submits: no further reminder of any kind, for a new due date or an overdue one.
    perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    ok := true; s := null; begin
      perform public.submit_checkpoint(cb, '1');
    exception when others then ok := false; s := sqlerrm; end;
    perform set_config('role', 'none', true);
    select count(*) into n2 from public.email_outbox where position(cb::text in dedupe_key) > 0;
    foreach counts in array array['5', '1', '-2'] loop
      update public.checkpoint_windows set due_date = current_date + counts::int where program_id = p1 and type = 'benchmark';
      perform public.queue_due_reminders();
    end loop;
    select count(*) into n from public.email_outbox where position(cb::text in dedupe_key) > 0;
    names := names || 'reminders: none after the startup submits'::text;
    oks := oks || (ok and n = n2); notes := notes || coalesce(s, 'rows before ' || n2 || ', after ' || n);
    update public.checkpoint_windows set is_open = false, due_date = null where program_id = p1 and type = 'benchmark';
    counts := null; s := null;
    perform set_config('role', 'authenticated', true);

    -- Integrity rules, checked with full privileges -----------------------
    perform set_config('role', 'none', true);
    ok := false; s := null; begin
      update public.scores set system_stage = 9 where id = score_a;
    exception when others then ok := true; s := sqlerrm; end;
    names := names || 'a stored score can never be changed'::text; oks := oks || ok; notes := notes || coalesce(s, 'update was allowed');
    ok := false; s := null; begin
      insert into public.enrollments (tenant_id, startup_id, program_id) values (t1, sa, p2);
    exception when others then ok := true; s := sqlerrm; end;
    names := names || 'a startup cannot be enrolled in another tenant''s program'::text; oks := oks || ok; notes := notes || coalesce(s, 'insert was allowed');
    ok := public.evidence_path_enrollment(t1 || '/' || ea || '/' || ca || '/file.pdf') = ea
      and public.evidence_path_enrollment(t2 || '/' || ea || '/' || ca || '/file.pdf') is null;
    names := names || 'evidence file paths are tied to tenant, enrollment and checkpoint'::text; oks := oks || ok; notes := notes || 'path check'::text;

    -- Remove founder ---------------------------------------------------------
    -- Startup R in tenant 1, program P1, with five founders and an unsent invitation for x2.
    perform set_config('role', 'none', true);
    insert into public.startups (tenant_id, name) values (t1, 'R') returning id into sr;
    insert into public.enrollments (tenant_id, startup_id, program_id) values (t1, sr, p1) returning id into er;
    insert into public.startup_members (startup_id, user_id) values (sr, x1), (sr, x2), (sr, x3), (sr, x4), (sr, fc);
    insert into public.email_outbox (tenant_id, to_email, template, payload, status)
    select t1, p.email, 'invitation', jsonb_build_object('role', 'founder', 'context', 'R', 'program_id', p1), 'held'
    from public.profiles p where p.id = x2 returning id into rf_out;
    perform set_config('role', 'authenticated', true);

    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    perform set_config('role', 'anon', true);
    ok := false; s := null; begin
      perform public.remove_founder(sr, x2);
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    perform set_config('role', 'authenticated', true);
    names := names || 'remove founder: signed-out visitors are refused'::text; oks := oks || ok; notes := notes || coalesce(s, 'removal was allowed');
    for loop_n in 1..2 loop
      perform set_config('request.jwt.claims', json_build_object('sub', case loop_n when 1 then x1 else m2 end, 'role', 'authenticated')::text, true);
      ok := false; s := null; begin
        perform public.remove_founder(sr, x2);
      exception when insufficient_privilege then ok := (sqlerrm = 'Not allowed'); s := sqlerrm; end;
      names := names || (case loop_n when 1 then 'remove founder: a founder of the startup gets Not allowed'
                                   else 'remove founder: another tenant''s manager gets Not allowed' end)::text;
      oks := oks || ok; notes := notes || coalesce(s, 'removal was allowed');
    end loop;

    -- The program's manager removes x2: membership gone, slot free, nothing else lost.
    perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
    n := null; s := null; begin
      n := public.remove_founder(sr, x2);
    exception when others then s := sqlerrm; end;
    perform set_config('role', 'none', true);
    select count(*) into n2 from public.startup_members where startup_id = sr and user_id = x2;
    ok := n = 4 and n2 = 0
      and exists (select 1 from public.startups where id = sr)
      and exists (select 1 from public.enrollments where id = er)
      and exists (select 1 from auth.users where id = x2)
      and exists (select 1 from public.profiles where id = x2);
    ok2 := (select status = 'skipped' from public.email_outbox where id = rf_out);
    select count(*) into nd from public.audit_log
    where action = 'remove_founder' and actor = m1 and table_name = 'startup_members' and row_id = x2::text
      and tenant_id = t1 and new_row -> 'ids' ->> 'startup_id' = sr::text and new_row::text not like '%@%';
    insert into public.startup_members (startup_id, user_id) values (sr, x2);
    select count(*) into nf from public.startup_members where startup_id = sr;
    delete from public.startup_members where startup_id = sr and user_id = x2;
    perform set_config('role', 'authenticated', true);
    names := names || 'remove founder: the program''s manager removes one; startup, enrollment and account stay'::text;
    oks := oks || ok; notes := notes || coalesce(s, 'left: ' || n || ', still a member: ' || n2);
    names := names || 'remove founder: their held invitation is skipped, not sent'::text;
    oks := oks || coalesce(ok2, false); notes := notes || ('invitation skipped: ' || coalesce(ok2::text, 'missing'));
    names := names || 'remove founder: one audit row with ids only, no address'::text;
    oks := oks || (nd = 1); notes := notes || ('remove_founder audit rows: ' || nd);
    names := names || 'remove founder: the freed slot takes a fifth founder again'::text;
    oks := oks || (nf = 5); notes := notes || ('founders after re-adding: ' || nf);

    ok := false; s := null; begin
      perform public.remove_founder(sr, x2);
    exception when no_data_found then ok := true; s := sqlerrm; end;
    names := names || 'remove founder: someone who is not a founder of the startup is refused'::text; oks := oks || ok; notes := notes || coalesce(s, 'removal was allowed');

    -- The customer admin of the tenant may remove too; the last founder cannot be removed.
    perform set_config('request.jwt.claims', json_build_object('sub', ta1, 'role', 'authenticated')::text, true);
    ok := true; s := null; begin
      perform public.remove_founder(sr, x3);
      perform public.remove_founder(sr, x4);
      perform public.remove_founder(sr, fc);
    exception when others then ok := false; s := sqlerrm; end;
    names := names || 'remove founder: the tenant''s customer admin can remove founders'::text; oks := oks || ok; notes := notes || coalesce(s, 'removed');
    ok := false; s := null; begin
      perform public.remove_founder(sr, x1);
    exception when check_violation then ok := true; s := sqlerrm; end;
    perform set_config('role', 'none', true);
    select count(*) into n from public.startup_members where startup_id = sr and user_id = x1;
    perform set_config('role', 'authenticated', true);
    names := names || 'remove founder: the last founder of a startup cannot be removed'::text; oks := oks || (ok and n = 1); notes := notes || coalesce(s, 'removal was allowed');

    -- Founders leave only through remove_founder (20261220160000) ------------------------------
    perform set_config('role', 'none', true);
    insert into public.startups (tenant_id, name) values (t1, 'Q') returning id into sq;
    insert into public.enrollments (tenant_id, startup_id, program_id) values (t1, sq, p1);
    insert into public.startup_members (startup_id, user_id) values (sq, x1), (sq, x2), (sq, x3);
    perform set_config('role', 'authenticated', true);
    foreach who in array array[m1, ta1, admin] loop
      perform set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true);
      s := null; begin
        delete from public.startup_members where startup_id = sq and user_id = x3;
      exception when others then s := sqlerrm; end;
      perform set_config('role', 'none', true);
      select count(*) into n from public.startup_members where startup_id = sq;
      perform set_config('role', 'authenticated', true);
      names := names || ('a direct delete on startup_members removes nothing: ' ||
                         case who when m1 then 'program manager' when ta1 then 'customer admin' else 'Merstra admin' end)::text;
      oks := oks || (n = 3); notes := notes || (coalesce(s, 'no error') || '; founders left: ' || n);
    end loop;
    perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
    n := null; s := null; begin
      n := public.remove_founder(sq, x3);
    exception when others then s := sqlerrm; end;
    names := names || 'remove_founder still removes a founder after the direct delete is gone'::text;
    oks := oks || (n = 2); notes := notes || coalesce(s, 'founders left: ' || n);
    perform set_config('request.jwt.claims', json_build_object('sub', ta1, 'role', 'authenticated')::text, true);
    s := null; begin
      perform public.delete_startup(sq);
    exception when others then s := sqlerrm; end;
    perform set_config('role', 'none', true);
    select count(*) into n from public.startup_members where startup_id = sq;
    select count(*) into n2 from public.startups where id = sq;
    perform set_config('role', 'authenticated', true);
    names := names || 'deleting a startup still removes its memberships (cascade)'::text;
    oks := oks || (n = 0 and n2 = 0 and s is null); notes := notes || coalesce(s, 'memberships left: ' || n || ', startup rows: ' || n2);

    -- Email preferences (20261220170000, 20261220171000) ------------------------------------
    -- Startup M in P1 with founders x2 and x3, its Benchmark not started, the window due in 5 days.
    perform set_config('role', 'none', true);
    insert into public.startups (tenant_id, name) values (t1, 'M') returning id into sm2;
    insert into public.enrollments (tenant_id, startup_id, program_id) values (t1, sm2, p1) returning id into em2;
    select id into cm2 from public.checkpoints where enrollment_id = em2 and type = 'benchmark';
    insert into public.startup_members (startup_id, user_id) values (sm2, x2), (sm2, x3);
    update public.checkpoint_windows set is_open = true, due_date = current_date + 5 where program_id = p1 and type = 'benchmark';
    perform set_config('role', 'authenticated', true);

    -- A founder reads and changes only their own preference.
    perform set_config('request.jwt.claims', json_build_object('sub', x2, 'role', 'authenticated')::text, true);
    s := null; ok := null; ok2 := null; begin
      select reminders into ok from public.get_email_preferences();
      perform public.set_reminder_preference(false);
      select reminders into ok2 from public.get_email_preferences();
    exception when others then s := sqlerrm; end;
    perform set_config('role', 'none', true);
    -- Only the people this test created: real rows on staging must not change the count.
    select count(*) into n from public.email_preferences where user_id = any (array[admin, ta1, m1, m2, fa, fb, fc, x1, x2, x3, x4]);
    select count(*) into n2 from public.email_preferences where user_id = x2 and reminders = false;
    perform set_config('role', 'authenticated', true);
    names := names || 'email preferences: a founder reads theirs (on by default) and turns reminders off, for themselves only'::text;
    oks := oks || (ok is true and ok2 is false and n = 1 and n2 = 1);
    notes := notes || coalesce(s, 'before: ' || ok || ', after: ' || ok2 || ', rows: ' || n || ', own off: ' || n2);
    perform set_config('request.jwt.claims', json_build_object('sub', x3, 'role', 'authenticated')::text, true);
    select reminders into ok from public.get_email_preferences();
    names := names || 'email preferences: another person sees their own setting, not someone else''s'::text;
    oks := oks || (ok is true); notes := notes || ('x3 sees: ' || coalesce(ok::text, 'null'));
    ok := false; s := null; begin
      perform 1 from public.email_preferences;
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    ok2 := false; begin
      update public.email_preferences set reminders = true where user_id = x2;
    exception when insufficient_privilege then ok2 := true; end;
    names := names || 'email preferences: no direct read or write of the table for signed-in people'::text;
    oks := oks || (ok and ok2); notes := notes || coalesce(s, 'direct access was allowed');
    ok := false; s := null; begin
      perform public.unsubscribe_reminders(x3);
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    names := names || 'email preferences: the service-only unsubscribe_reminders cannot be called by a signed-in person'::text;
    oks := oks || ok; notes := notes || coalesce(s, 'call was allowed');
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    perform set_config('role', 'anon', true);
    ok := false; ok2 := false; s := null; begin
      perform public.get_email_preferences();
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    begin
      perform public.set_reminder_preference(false);
    exception when insufficient_privilege then ok2 := true; end;
    perform set_config('role', 'authenticated', true);
    names := names || 'email preferences: signed-out visitors can neither read nor change any'::text;
    oks := oks || (ok and ok2); notes := notes || coalesce(s, 'call was allowed');

    -- Reminders skip the founder who opted out and still go to the other founder.
    perform set_config('role', 'none', true);
    perform public.queue_due_reminders();
    select count(*) filter (where to_email = (select email from public.profiles where id = x2)),
           count(*) filter (where to_email = (select email from public.profiles where id = x3))
    into n, n2 from public.email_outbox where position(cm2::text in dedupe_key) > 0 and template = 'reminder';
    names := names || 'email preferences: queue_due_reminders queues nothing for a founder who opted out, and still for the other'::text;
    oks := oks || (n = 0 and n2 = 1); notes := notes || ('opted-out rows: ' || n || ', other founder rows: ' || n2);

    -- Opting in again restores reminders from the next run.
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', x2, 'role', 'authenticated')::text, true);
    perform public.set_reminder_preference(true);
    perform set_config('role', 'none', true);
    perform public.queue_due_reminders();
    select count(*) filter (where to_email = (select email from public.profiles where id = x2)),
           count(*) filter (where to_email = (select email from public.profiles where id = x3))
    into n, n2 from public.email_outbox where position(cm2::text in dedupe_key) > 0 and template = 'reminder';
    names := names || 'email preferences: opting in again restores reminders, without a second one for the other founder'::text;
    oks := oks || (n = 1 and n2 = 1); notes := notes || ('rows after opting in: ' || n || ', other founder rows: ' || n2);

    -- The service-only function turns reminders off for a known person and does nothing for an unknown id.
    s := null; begin
      perform public.unsubscribe_reminders(x3);
      perform public.unsubscribe_reminders(ghost);
    exception when others then s := sqlerrm; end;
    select count(*) into n from public.email_preferences where user_id = x3 and reminders = false;
    -- The test's own people, plus the unknown id: still x2 and x3 only, and nothing for the unknown id.
    select count(*) into n2 from public.email_preferences where user_id = any (array[admin, ta1, m1, m2, fa, fb, fc, x1, x2, x3, x4, ghost]);
    update public.checkpoint_windows set is_open = false, due_date = null where program_id = p1 and type = 'benchmark';
    perform set_config('role', 'authenticated', true);
    names := names || 'email preferences: unsubscribe_reminders turns off a known person and says nothing about an unknown id'::text;
    oks := oks || (s is null and n = 1 and n2 = 2); notes := notes || coalesce(s, 'x3 off: ' || n || ', rows: ' || n2);

    -- Consent purposes -------------------------------------------------------
    -- Backfill: every consent record (on staging, the real ones given before the purposes change)
    -- has its notice in the history, and its research answer wherever one is stored.
    perform set_config('role', 'none', true);
    select count(*) into n from public.consents c
    where not exists (select 1 from public.consent_events e where e.user_id = c.user_id and e.purpose = 'essential' and e.text_version = c.version)
       or (c.research_version is not null
           and not exists (select 1 from public.consent_events e where e.user_id = c.user_id and e.purpose = 'research' and e.text_version = c.research_version));
    -- Research is no longer asked since 23 December 2026, so a record without a research answer is expected.
    select count(*) into n2 from public.consents c
    where c.research_version is null
      and exists (select 1 from public.consent_events e where e.user_id = c.user_id and e.purpose = 'research');
    names := names || 'consent backfill: every consent record has its notice in the history, and none lacks a research answer that the history holds'::text;
    oks := oks || (n = 0 and n2 = 0); notes := notes || ('records missing history: ' || n || ', records missing a research answer that is in the history: ' || n2);

    insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    select u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
           'rls-test-' || u || '@example.org', '{}', '{}', now(), now()
    from unnest(array[cu1, cu2]) u;
    perform set_config('role', 'authenticated', true);

    -- A founder answers the first-sign-in screen: the notice, research yes, marketing no.
    perform set_config('request.jwt.claims', json_build_object('sub', cu1, 'role', 'authenticated')::text, true);
    s := null; begin
      perform public.record_consent('n-test', true, 'r-test', false, 'm-test');
    exception when others then s := sqlerrm; end;
    perform set_config('role', 'none', true);
    select count(*) into n from public.consents
    where user_id = cu1 and version = 'n-test' and research_opt_in and research_version = 'r-test'
      and not marketing_opt_in and marketing_version = 'm-test' and research_decided_at is not null and marketing_decided_at is not null;
    select count(*) into n2 from public.consent_events where user_id = cu1 and source = 'first_sign_in';
    perform set_config('role', 'authenticated', true);
    names := names || 'consent: record_consent stores the notice and each choice with its version, for the caller'::text;
    oks := oks || (s is null and n = 1 and n2 = 3); notes := notes || coalesce(s, 'current rows: ' || n || ', events: ' || n2);

    -- Asked again for marketing only: research is not on the screen, so it is kept.
    s := null; begin
      perform public.record_consent('n-test', null, null, true, 'm-test2');
    exception when others then s := sqlerrm; end;
    select count(*) into n from public.my_consent() where research and research_version = 'r-test' and marketing and marketing_version = 'm-test2';
    select count(*) into n2 from public.consent_events where user_id = cu1;
    names := names || 'consent: a choice not asked again is kept; the history grows, nothing is overwritten'::text;
    oks := oks || (s is null and n = 1 and n2 = 5); notes := notes || coalesce(s, 'my_consent matches: ' || n || ', own events: ' || n2);

    -- set_consent_choice: withdraws one optional choice; essential cannot be switched off.
    s := null; begin
      perform public.set_consent_choice('research', false, 'r-test');
    exception when others then s := sqlerrm; end;
    ok := false; begin
      perform public.set_consent_choice('essential', false, 'n-test');
    exception when invalid_parameter_value then ok := true; end;
    ok2 := false; begin
      perform public.set_consent_choice('analytics', true, 'a-test');
    exception when invalid_parameter_value then ok2 := true; end;
    select count(*) into n from public.my_consent() where not research and marketing;
    select count(*) into n2 from public.consent_events where user_id = cu1 and purpose = 'research' and not granted and source = 'consent_centre';
    names := names || 'consent: set_consent_choice withdraws research for the caller and refuses essential and unknown purposes'::text;
    oks := oks || (s is null and ok and ok2 and n = 1 and n2 = 1);
    notes := notes || coalesce(s, 'withdrawn: ' || n || ', events: ' || n2 || ', essential refused: ' || ok || ', unknown refused: ' || ok2);

    -- No direct writes: the dropped policies leave consents read-only, and the history takes no writes.
    begin
      update public.consents set version = 'forged', accepted_at = now() - interval '1 year' where user_id = cu1;
    exception when insufficient_privilege then null; end;
    select count(*) into n from public.my_consent() where notice_version = 'n-test';
    ok := false; begin
      insert into public.consents (user_id, version) values (cu2, 'forged');
    exception when insufficient_privilege then ok := true; end;
    ok2 := false; s := null; begin
      insert into public.consent_events (user_id, purpose, granted, text_version, source) values (cu1, 'research', true, 'x', 'consent_centre');
    exception when insufficient_privilege then ok2 := true; s := sqlerrm; end;
    names := names || 'consent: no direct insert or update of consents, and no direct insert into the history'::text;
    oks := oks || (n = 1 and ok and ok2); notes := notes || ('unchanged: ' || n || ', consents insert refused: ' || ok || ', history insert refused: ' || ok2);
    ok := false; begin
      update public.consent_events set granted = true where user_id = cu1;
    exception when insufficient_privilege then ok := true; end;
    ok2 := false; begin
      delete from public.consent_events where user_id = cu1;
    exception when insufficient_privilege then ok2 := true; end;
    names := names || 'consent: a signed-in person cannot change or delete their history'::text;
    oks := oks || (ok and ok2); notes := notes || ('update refused: ' || ok || ', delete refused: ' || ok2);

    -- Another person writes and reads only their own; withdrawing before any answer is refused.
    perform set_config('request.jwt.claims', json_build_object('sub', cu2, 'role', 'authenticated')::text, true);
    ok := false; begin
      perform public.set_consent_choice('marketing', true, 'm-test');
    exception when invalid_parameter_value then ok := true; end;
    select count(*) into n from public.my_consent();
    select count(*) into n2 from public.consent_events where user_id = cu1;
    perform public.record_consent('n-test', false, 'r-test', false, 'm-test');
    select count(*) into n3 from public.my_consent() where not research and not marketing;
    names := names || 'consent: another person sees only their own consent and history, and must answer the notice first'::text;
    oks := oks || (ok and n = 0 and n2 = 0 and n3 = 1);
    notes := notes || ('choice before notice refused: ' || ok || ', rows before: ' || n || ', sees cu1 events: ' || n2 || ', own after: ' || n3);
    perform set_config('role', 'none', true);
    select count(*) into n from public.consents where user_id = cu1 and not research_opt_in and marketing_opt_in;
    names := names || 'consent: one person''s answer never changes another person''s'::text;
    oks := oks || (n = 1); notes := notes || ('cu1 unchanged: ' || n);

    -- The history is append-only even for privileged roles; the audit log keeps ids only.
    ok := false; begin
      update public.consent_events set granted = true where user_id = cu1;
    exception when insufficient_privilege then ok := true; end;
    select count(*) into n from public.audit_log
    where table_name = 'consent_events' and action = 'INSERT' and actor = cu1 and new_row -> 'ids' ->> 'user_id' = cu1::text
      and not (new_row ? 'granted') and not (new_row ? 'purpose') and old_row is null;
    names := names || 'consent: the history cannot be edited by anyone, and each choice is audited by id only'::text;
    oks := oks || (ok and n = 6); notes := notes || ('privileged update refused: ' || ok || ', audit rows: ' || n);

    -- Visitors cannot call the functions at all.
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    perform set_config('role', 'anon', true);
    ok := false; begin
      perform public.record_consent('n-test', null, null, null, null);
    exception when insufficient_privilege then ok := true; end;
    ok2 := false; begin
      perform 1 from public.my_consent();
    exception when insufficient_privilege then ok2 := true; end;
    perform set_config('role', 'none', true);
    names := names || 'consent: visitors cannot record or read consent'::text;
    oks := oks || (ok and ok2); notes := notes || ('record refused: ' || ok || ', read refused: ' || ok2);

    -- Privacy requests (leads.kind = privacy_request) --------------------------
    -- Written here with the privileged role, as the lead function does with the service role.
    insert into public.leads (kind, full_name, work_email, message, request_type, consent_version, consent_at)
    values ('privacy_request', 'RLS test', 'rls-test-privacy@example.org', 'Please delete my data.', 'delete', 'test', now())
    returning id into lead_pr;
    insert into public.leads (kind, work_email, consent_version, consent_at)
    values ('demo', 'rls-test-demo@example.org', 'test', now()) returning id into lead_demo;
    select count(*) into n from public.leads where id in (lead_pr, lead_demo) and handled_at is null;
    names := names || 'privacy request: stored with its type; other kinds still need none; handled_at starts empty'::text;
    oks := oks || (lead_pr is not null and lead_demo is not null and n = 2); notes := notes || ('open rows: ' || n);

    ok := false; s := null; begin
      insert into public.leads (kind, work_email, consent_version, consent_at)
      values ('privacy_request', 'rls-test-privacy@example.org', 'test', now());
    exception when check_violation then ok := true; s := sqlerrm; end;
    ok2 := false; begin
      insert into public.leads (kind, work_email, request_type, consent_version, consent_at)
      values ('contact', 'rls-test-demo@example.org', 'access', 'test', now());
    exception when check_violation then ok2 := true; end;
    names := names || 'privacy request: the type is required for privacy requests and refused on any other kind'::text;
    oks := oks || (ok and ok2); notes := notes || ('missing type refused: ' || ok || ', type on contact refused: ' || ok2);

    ok := false; begin
      insert into public.leads (kind, work_email, request_type, consent_version, consent_at)
      values ('privacy_request', 'rls-test-privacy@example.org', 'sell', 'test', now());
    exception when check_violation then ok := true; end;
    ok2 := false; begin
      insert into public.leads (kind, work_email, consent_version, consent_at)
      values ('newsletter', 'rls-test-privacy@example.org', 'test', now());
    exception when check_violation then ok2 := true; end;
    names := names || 'privacy request: unknown request types and unknown kinds are refused'::text;
    oks := oks || (ok and ok2); notes := notes || ('unknown type refused: ' || ok || ', unknown kind refused: ' || ok2);

    -- Visitors can neither read nor write leads.
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    perform set_config('role', 'anon', true);
    ok := false; begin
      perform 1 from public.leads limit 1;
    exception when insufficient_privilege then ok := true; end;
    ok2 := false; begin
      insert into public.leads (kind, work_email, request_type, consent_version, consent_at)
      values ('privacy_request', 'rls-test-anon@example.org', 'access', 'test', now());
    exception when insufficient_privilege then ok2 := true; end;
    perform set_config('role', 'none', true);
    names := names || 'privacy request: visitors cannot read or write leads'::text;
    oks := oks || (ok and ok2); notes := notes || ('read refused: ' || ok || ', insert refused: ' || ok2);

    -- Signed in: only a Merstra admin sees the request; nobody signed in can write or mark it handled.
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', fa, 'role', 'authenticated')::text, true);
    select count(*) into n from public.leads where id = lead_pr;
    perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
    select n + count(*) into n from public.leads where id = lead_pr;
    perform set_config('request.jwt.claims', json_build_object('sub', ta1, 'role', 'authenticated')::text, true);
    select n + count(*) into n from public.leads where id = lead_pr;
    perform set_config('request.jwt.claims', json_build_object('sub', admin, 'role', 'authenticated')::text, true);
    select count(*) into n2 from public.leads where id = lead_pr;
    ok := false; begin
      update public.leads set handled_at = now() where id = lead_pr;
    exception when insufficient_privilege then ok := true; end;
    perform set_config('role', 'none', true);
    select count(*) into n3 from public.leads where id = lead_pr and handled_at is null;
    names := names || 'privacy request: only a Merstra admin can read it, and nobody signed in can change it'::text;
    oks := oks || (n = 0 and n2 = 1 and ok and n3 = 1);
    notes := notes || ('seen by founder, manager, customer admin: ' || n || ', by admin: ' || n2 || ', admin update refused: ' || ok || ', still open: ' || n3);

    -- Phone or WhatsApp number on a lead (leads.phone) ---------------------------
    -- Written with the privileged role, as the lead function does with the service role.
    perform set_config('role', 'none', true);
    insert into public.leads (kind, work_email, phone, consent_version, consent_at)
    values ('demo', 'rls-test-phone@example.org', '+91 (484) 555-0100', 'test', now()) returning id into lead_ph;
    select phone into s from public.leads where id = lead_ph;
    select count(*) into n from public.leads where id = lead_demo and phone is null;
    names := names || 'lead phone: stored as sent; optional, so a lead without one stays null'::text;
    oks := oks || (s = '+91 (484) 555-0100' and n = 1); notes := notes || ('stored: ' || coalesce(s, 'null') || ', null on other lead: ' || n);

    ok := false; begin
      insert into public.leads (kind, work_email, phone, consent_version, consent_at)
      values ('demo', 'rls-test-phone@example.org', repeat('1', 31), 'test', now());
    exception when check_violation then ok := true; end;
    ok2 := true; begin
      insert into public.leads (kind, work_email, phone, consent_version, consent_at)
      values ('demo', 'rls-test-phone@example.org', repeat('1', 30), 'test', now());
    exception when check_violation then ok2 := false; end;
    names := names || 'lead phone: longer than 30 characters is refused; 30 is accepted'::text;
    oks := oks || (ok and ok2); notes := notes || ('31 refused: ' || ok || ', 30 accepted: ' || ok2);

    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    perform set_config('role', 'anon', true);
    ok := false; begin
      perform phone from public.leads where id = lead_ph;
    exception when insufficient_privilege then ok := true; end;
    perform set_config('role', 'none', true);
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', fa, 'role', 'authenticated')::text, true);
    select count(phone) into n from public.leads where id = lead_ph;
    perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
    select n + count(phone) into n from public.leads where id = lead_ph;
    perform set_config('request.jwt.claims', json_build_object('sub', ta1, 'role', 'authenticated')::text, true);
    select n + count(phone) into n from public.leads where id = lead_ph;
    perform set_config('request.jwt.claims', json_build_object('sub', admin, 'role', 'authenticated')::text, true);
    select count(phone) into n2 from public.leads where id = lead_ph;
    perform set_config('role', 'none', true);
    names := names || 'lead phone: visitors cannot read it; only a Merstra admin can'::text;
    oks := oks || (ok and n = 0 and n2 = 1);
    notes := notes || ('visitor refused: ' || ok || ', seen by founder, manager, customer admin: ' || n || ', by admin: ' || n2);

    -- Download my data (my_data_export) -----------------------------------------
    -- By now startup A's Benchmark (ca) is submitted with scores; startup B's (cb) is submitted too.
    perform set_config('role', 'none', true);
    select count(*) into n from public.audit_log where action = 'my_data_export';
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', fa, 'role', 'authenticated')::text, true);
    doc := public.my_data_export();
    doc_text := doc::text;
    perform set_config('role', 'none', true);
    names := names || 'my data: a founder gets their own profile, startup, answers, evidence names and submitted scores'::text;
    oks := oks || (doc #>> '{profile,id}' = fa::text
                   and jsonb_array_length(doc -> 'startup_memberships') = 1
                   and doc #>> '{startup_memberships,0,startup_id}' = sa::text
                   and jsonb_array_length(doc #> '{founder,startups}') = 1
                   and doc_text like '%' || ca::text || '%'
                   and doc_text like '%cus.segment_clarity%'
                   and doc_text like '%https://example.org/a%'
                   and jsonb_path_exists(doc, '$.founder.startups[*].checkpoints[*] ? (@.checkpoint_id == $c).scores[*]', jsonb_build_object('c', ca::text)));
    notes := notes || ('memberships: ' || coalesce(jsonb_array_length(doc -> 'startup_memberships'), -1)
                       || ', startups: ' || coalesce(jsonb_array_length(doc #> '{founder,startups}'), -1));

    names := names || 'my data: nobody else''s data appears (other startups, checkpoints, people), and no storage paths or reviewer ids'::text;
    oks := oks || (doc_text not like '%' || sb::text || '%' and doc_text not like '%' || sd::text || '%'
                   and doc_text not like '%' || cb::text || '%' and doc_text not like '%' || cd::text || '%'
                   and doc_text not like '%' || fb::text || '%' and doc_text not like '%' || m1::text || '%'
                   and doc_text not like '%' || admin::text || '%'
                   and doc_text not like '%storage_path%' and doc_text not like '%uploaded_by%'
                   and doc_text not like '%reviewed_by%' and doc_text not like '%review_note%'
                   and doc_text not like '%ip_hash%' and doc_text not like '%audit%');
    notes := notes || ('document length: ' || length(doc_text));

    select count(*) into n2 from public.audit_log
    where action = 'my_data_export' and actor = fa and table_name = 'profiles' and row_id = fa::text
      and old_row is null and new_row is null;
    select count(*) - n into n3 from public.audit_log where action = 'my_data_export';
    names := names || 'my data: one audit row per download, ids only, no values'::text;
    oks := oks || (n2 = 1 and n3 = 1); notes := notes || ('rows for founder: ' || n2 || ', new rows: ' || n3);

    -- Decision 21 (22 Dec 2026): a founder's file leaves out what managers overrode, and keeps the
    -- founder's own answers, evidence and consent history. Startup A's Benchmark (ca) holds the
    -- manager's override made above. fa records a consent here; it is deleted again below.
    perform set_config('role', 'none', true);
    select count(*) into n from public.overrides where checkpoint_id = ca and justification like 'Signed pilot agreement%';
    select count(*) into n3 from public.consents where user_id = fa;
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', fa, 'role', 'authenticated')::text, true);
    s := null; begin
      perform public.record_consent('n-export', null, null, false, 'm-export');
      doc := public.my_data_export();
    exception when others then s := sqlerrm; end;
    doc_text := doc::text;
    perform set_config('role', 'none', true);
    names := names || 'my data: a founder''s file holds no override rows or override text'::text;
    oks := oks || (s is null and n >= 1
                   and not exists (select 1 from public.overrides o where o.checkpoint_id = ca and doc_text like '%' || o.id::text || '%')
                   and doc_text not like '%Signed pilot agreement%'
                   and doc_text not like '%override%' and doc_text not like '%justification%' and doc_text not like '%manager_stage%');
    notes := notes || coalesce(s, 'overrides on the founder''s checkpoint: ' || n || ', document length: ' || length(doc_text));

    names := names || 'my data: a founder''s file still holds their own answers, evidence and consent history'::text;
    oks := oks || (s is null and n3 = 0
                   and jsonb_path_exists(doc, '$.founder.startups[*].checkpoints[*] ? (@.checkpoint_id == $c).answers[*]', jsonb_build_object('c', ca::text))
                   and jsonb_path_exists(doc, '$.founder.startups[*].checkpoints[*] ? (@.checkpoint_id == $c).evidence[*]', jsonb_build_object('c', ca::text))
                   and doc_text like '%cus.segment_clarity%' and doc_text like '%https://example.org/a%'
                   and doc #>> '{consent,current,version}' = 'n-export'
                   and jsonb_path_exists(doc, '$.consent.history[*] ? (@.purpose == "essential" && @.text_version == "n-export")')
                   and jsonb_path_exists(doc, '$.consent.history[*] ? (@.purpose == "marketing" && @.text_version == "m-export")'));
    notes := notes || coalesce(s, 'consent rows before: ' || n3 || ', history entries: ' || coalesce(jsonb_array_length(doc #> '{consent,history}'), -1));

    -- Clean up: remove the consent fa recorded for this test.
    delete from public.consent_events where user_id = fa and text_version in ('n-export', 'm-export');
    delete from public.consents where user_id = fa and version = 'n-export';

    -- A manager has no startup: no answers, evidence or scores at all.
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
    doc := public.my_data_export();
    perform set_config('role', 'none', true);
    names := names || 'my data: a manager gets their own document without any startup answers'::text;
    oks := oks || (doc #>> '{profile,id}' = m1::text and doc -> 'founder' = 'null'::jsonb
                   and jsonb_array_length(doc -> 'startup_memberships') = 0
                   and doc -> 'profile' -> 'roles' ? 'manager'
                   and doc::text not like '%cus.segment_clarity%' and doc::text not like '%' || sa::text || '%');
    notes := notes || ('founder part: ' || coalesce(doc ->> 'founder', 'null') || ', roles: ' || coalesce(doc #>> '{profile,roles}', '?'));

    -- Visitors cannot call it.
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    perform set_config('role', 'anon', true);
    ok := false; begin
      perform public.my_data_export();
    exception when insufficient_privilege then ok := true; end;
    perform set_config('role', 'none', true);
    names := names || 'my data: visitors are refused'::text;
    oks := oks || ok; notes := notes || ('refused: ' || ok);

    -- Security fixes (20261222120000_security_fixes.sql) ------------------
    -- B1. A person can change their own name but not the email on their profile.
    perform set_config('request.jwt.claims', json_build_object('sub', fa, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    ok := false; s := null; begin
      update public.profiles set email = 'someone-else@example.org' where id = fa;
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    perform set_config('role', 'none', true);
    select email into em from public.profiles where id = fa;
    names := names || 'security: a signed-in user cannot change their own profile email'::text;
    oks := oks || (ok and em = 'rls-test-' || fa || '@example.org'); notes := notes || (coalesce(s, 'update was allowed') || '; email now: ' || coalesce(em, 'null'));

    perform set_config('role', 'authenticated', true);
    ok := true; s := null; begin
      update public.profiles set full_name = 'Renamed Founder' where id = fa;
    exception when others then ok := false; s := sqlerrm; end;
    perform set_config('role', 'none', true);
    select full_name into em from public.profiles where id = fa;
    names := names || 'security: a signed-in user can still change their own name'::text;
    oks := oks || (ok and em = 'Renamed Founder'); notes := notes || coalesce(s, 'name now: ' || coalesce(em, 'null'));

    -- The invitation lookup finds accounts by the sign-in email only. A profile email set to someone
    -- else's address (as before this migration) is ignored.
    update public.profiles set email = 'future-manager@example.org' where id = fa;
    perform set_config('role', 'service_role', true);
    select count(*) into n from public.auth_user_ids(array['future-manager@example.org']);
    select max(user_id::text) into em from public.auth_user_ids(array['RLS-TEST-' || fa || '@EXAMPLE.ORG']);
    perform set_config('role', 'none', true);
    names := names || 'security: the invitation lookup ignores a changed profile email and uses the sign-in email'::text;
    oks := oks || (n = 0 and em = fa::text); notes := notes || ('matches for the profile email: ' || n || ', sign-in email gives: ' || coalesce(em, 'nothing'));

    perform set_config('role', 'authenticated', true);
    ok := false; begin
      perform public.auth_user_ids(array['rls-test-' || fa || '@example.org']);
    exception when insufficient_privilege then ok := true; end;
    perform set_config('role', 'none', true);
    names := names || 'security: signed-in users cannot look accounts up by email'::text; oks := oks || ok; notes := notes || ('refused: ' || ok);

    -- The profile email follows the sign-in email when it changes.
    update auth.users set email = 'rls-test-renamed-' || fa || '@example.org' where id = fa;
    select email into em from public.profiles where id = fa;
    names := names || 'security: the profile email follows a change of the sign-in email'::text;
    oks := oks || (em = 'rls-test-renamed-' || fa || '@example.org'); notes := notes || ('profile email: ' || coalesce(em, 'null'));

    -- S8. complete_plan_action only touches evidence of the plan's own enrollment.
    insert into public.plans (checkpoint_id) values (ca) returning id into pl;
    insert into public.plan_actions (plan_id, dimension, action, proof, owner)
    values (pl, 'CUS', 'Talk to ten buyers', 'Call notes', 'Founder') returning id into act;
    insert into public.evidence (checkpoint_id, kind, url, evidence_type, dimension)
    values (cd, 'link', 'https://example.org/other-tenant', 'conversation_notes', 'CUS') returning id into ev_d;

    perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    ok := false; s := null; begin
      update public.plan_actions set evidence_id = ev_d where id = act;
    exception when insufficient_privilege then ok := true; s := sqlerrm; end;
    ok2 := true; begin
      update public.plan_actions set owner = 'Program manager' where id = act;
    exception when others then ok2 := false; s := coalesce(s, '') || ' / ' || sqlerrm; end;
    perform set_config('role', 'none', true);
    names := names || 'security: a manager cannot set a plan action''s evidence link, and can still edit the action'::text;
    oks := oks || (ok and ok2); notes := notes || coalesce(s, 'evidence link was writable');

    -- An evidence link stored before the fix and pointing at another tenant's evidence is ignored.
    update public.plan_actions set evidence_id = ev_d, status = 'done' where id = act;
    perform set_config('role', 'authenticated', true);
    ok := true; s := null; begin
      perform public.complete_plan_action(act, false);
    exception when others then ok := false; s := sqlerrm; end;
    perform set_config('role', 'none', true);
    select count(*) into n from public.evidence where id = ev_d;
    select count(*) into n2 from public.plan_actions where id = act and status = 'open' and evidence_id is null;
    names := names || 'security: undoing a plan action never deletes another enrollment''s evidence'::text;
    oks := oks || (ok and n = 1 and n2 = 1 and public.checkpoint_is_editable(cd));
    notes := notes || coalesce(s, 'other evidence left: ' || n || ', action reopened: ' || n2 || ', that checkpoint editable: ' || public.checkpoint_is_editable(cd));

    -- Allowed caller (the program's manager) completes it; a manager of another program cannot.
    perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    ok := false; s := null; begin
      perform public.complete_plan_action(act, true, 'https://example.org/proof');
    exception when others then ok := (sqlerrm = 'Not allowed'); s := sqlerrm; end;
    perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
    ok2 := true; begin
      perform public.complete_plan_action(act, true, 'https://example.org/proof');
    exception when others then ok2 := false; s := coalesce(s, '') || ' / ' || sqlerrm; end;
    perform set_config('role', 'none', true);
    select count(*) into n from public.plan_actions where id = act and status = 'done' and proof_url = 'https://example.org/proof';
    names := names || 'security: complete_plan_action works for the program''s manager and refuses another program''s manager'::text;
    oks := oks || (ok and ok2 and n = 1); notes := notes || (coalesce(s, '?') || '; done with proof: ' || n);

    -- S10. Websites and proof links must be http or https (new and changed rows).
    perform set_config('role', 'authenticated', true);
    ok := false; s := null; begin
      update public.startups set website = 'javascript:alert(1)' where id = sa;
    exception when check_violation then ok := true; s := sqlerrm; end;
    ok2 := true; begin
      update public.startups set website = 'https://a.example.org' where id = sa;
    exception when others then ok2 := false; s := coalesce(s, '') || ' / ' || sqlerrm; end;
    perform set_config('role', 'none', true);
    names := names || 'security: a startup website must be http or https'::text; oks := oks || (ok and ok2); notes := notes || coalesce(s, 'javascript: website was stored');
    ok := false; s := null; begin
      update public.plan_actions set proof_url = 'javascript:alert(1)' where id = act;
    exception when check_violation then ok := true; s := sqlerrm; end;
    names := names || 'security: a plan proof link must be http or https, even for a privileged writer'::text; oks := oks || ok; notes := notes || coalesce(s, 'javascript: proof link was stored');
    perform set_config('role', 'authenticated', true);
    ok := false; s := null; begin
      perform public.import_startups(p1, '[{"line":2,"name":"Bad site","website":"javascript:alert(1)"}]'::jsonb);
    exception when invalid_parameter_value then ok := true; s := sqlerrm; end;
    perform set_config('role', 'none', true);
    names := names || 'security: the import refuses a website that is not http or https'::text; oks := oks || ok; notes := notes || coalesce(s, 'import was allowed');

    raise exception 'ROLLBACK_FIXTURES';
  exception when others then
    perform set_config('role', 'none', true);
    if sqlerrm <> 'ROLLBACK_FIXTURES' then
      names := names || 'TEST RUN ABORTED'::text; oks := oks || false; notes := notes || sqlerrm;
    end if;
  end;
  return query select names[gs.idx], oks[gs.idx], notes[gs.idx] from generate_subscripts(names, 1) as gs(idx);
end $fn$;

select * from pg_temp.rls_tests();
