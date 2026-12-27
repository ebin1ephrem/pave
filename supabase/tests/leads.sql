-- Access tests for public.leads. Run the whole file as one batch with a privileged role
-- (same as rls.sql). Every row it creates is rolled back. The final SELECT lists every test.
create or replace function pg_temp.leads_tests() returns table (test text, passed boolean, detail text)
language plpgsql as $fn$
declare
  names text[] := '{}'; oks boolean[] := '{}'; notes text[] := '{}';
  admin uuid := gen_random_uuid(); member uuid := gen_random_uuid(); n int; ok boolean; s text;
begin
  begin
    insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    select u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
           'leads-test-' || u || '@example.org', '{}', '{}', now(), now()
    from unnest(array[admin, member]) u;
    insert into public.platform_admins (user_id) values (admin);
    insert into public.leads (kind, work_email, consent_version, consent_at)
    values ('demo', 'lead-test@example.org', 'test', now());

    -- Signed-out visitors --------------------------------------------------
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    perform set_config('role', 'anon', true);
    ok := false; s := null; begin
      insert into public.leads (kind, work_email, consent_version, consent_at) values ('demo', 'x@example.org', 'test', now());
    exception when others then ok := true; s := sqlerrm; end;
    names := names || 'signed-out visitors cannot insert a lead'::text; oks := oks || ok; notes := notes || coalesce(s, 'insert was allowed');
    ok := false; s := null; begin
      select count(*) into n from public.leads; s := 'rows visible: ' || n;
    exception when others then ok := true; s := sqlerrm; end;
    names := names || 'signed-out visitors cannot read leads'::text; oks := oks || ok; notes := notes || s;

    -- A signed-in user who is not a Merstra admin --------------------------
    perform set_config('request.jwt.claims', json_build_object('sub', member, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    ok := false; s := null; begin
      insert into public.leads (kind, work_email, consent_version, consent_at) values ('demo', 'y@example.org', 'test', now());
    exception when others then ok := true; s := sqlerrm; end;
    names := names || 'signed-in users cannot insert a lead'::text; oks := oks || ok; notes := notes || coalesce(s, 'insert was allowed');
    select count(*) into n from public.leads;
    names := names || 'signed-in users who are not admins see no leads'::text; oks := oks || (n = 0); notes := notes || ('rows visible: ' || n);
    ok := false; s := null; begin
      update public.leads set status = 'x'; get diagnostics n = row_count; ok := (n = 0); s := 'rows updated: ' || n;
    exception when others then ok := true; s := sqlerrm; end;
    names := names || 'signed-in users cannot change leads'::text; oks := oks || ok; notes := notes || s;

    -- A Merstra admin -------------------------------------------------------
    perform set_config('request.jwt.claims', json_build_object('sub', admin, 'role', 'authenticated')::text, true);
    select count(*) into n from public.leads where work_email = 'lead-test@example.org';
    names := names || 'Merstra admins can read leads'::text; oks := oks || (n = 1); notes := notes || ('rows visible: ' || n);
    ok := false; s := null; begin
      insert into public.leads (kind, work_email, consent_version, consent_at) values ('demo', 'z@example.org', 'test', now());
    exception when others then ok := true; s := sqlerrm; end;
    names := names || 'Merstra admins cannot insert through the API either'::text; oks := oks || ok; notes := notes || coalesce(s, 'insert was allowed');

    -- Integrity --------------------------------------------------------------
    perform set_config('role', 'none', true);
    ok := false; s := null; begin
      insert into public.leads (kind, work_email, consent_version, consent_at) values ('newsletter', 'w@example.org', 'test', now());
    exception when others then ok := true; s := sqlerrm; end;
    names := names || 'only the four kinds are accepted'::text; oks := oks || ok; notes := notes || coalesce(s, 'insert was allowed');
    ok := false; s := null; begin
      insert into public.leads (kind, work_email, consent_version, consent_at) values ('demo', 'Mixed@Example.org', 'test', now());
    exception when others then ok := true; s := sqlerrm; end;
    names := names || 'emails are stored in lower case'::text; oks := oks || ok; notes := notes || coalesce(s, 'insert was allowed');

    raise exception 'ROLLBACK_FIXTURES';
  exception when others then
    perform set_config('role', 'none', true);
    if sqlerrm <> 'ROLLBACK_FIXTURES' then
      names := names || 'TEST RUN ABORTED'::text; oks := oks || false; notes := notes || sqlerrm;
    end if;
  end;
  return query select names[i], oks[i], notes[i] from generate_subscripts(names, 1) i;
end $fn$;

select * from pg_temp.leads_tests();
