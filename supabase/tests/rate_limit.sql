-- Rate-limiter tests. Run the whole file as one batch with a privileged role (same as rls.sql).
-- Every row it creates is rolled back. The final SELECT lists every test.
create or replace function pg_temp.rate_limit_tests() returns table (test text, passed boolean, detail text)
language plpgsql as $fn$
declare
  names text[] := '{}'; oks boolean[] := '{}'; notes text[] := '{}';
  b text := 'test:' || gen_random_uuid(); other text := 'test:' || gen_random_uuid();
  r boolean; results boolean[] := '{}'; n int; ok boolean; s text;
begin
  begin
    -- Counting, as the server function does (service role) --------------
    perform set_config('role', 'service_role', true);
    for i in 1..3 loop results := results || public.rate_limit_hit(b, 3, 60); end loop;
    names := names || 'allows calls up to the limit'::text; oks := oks || (results = array[true, true, true]); notes := notes || results::text;
    r := public.rate_limit_hit(b, 3, 60);
    names := names || 'refuses the call after the limit'::text; oks := oks || (r = false); notes := notes || ('4th call allowed: ' || r);
    r := public.rate_limit_hit(other, 3, 60);
    names := names || 'buckets are counted separately'::text; oks := oks || (r = true); notes := notes || ('other bucket allowed: ' || r);
    select sum(hits) into n from public.rate_limits where bucket = b;
    names := names || 'one row per bucket and window, counting every hit'::text; oks := oks || (n = 4); notes := notes || ('hits stored: ' || n);
    ok := false; s := null; begin
      perform public.rate_limit_hit(b, 0, 60);
    exception when others then ok := true; s := sqlerrm; end;
    names := names || 'invalid limits are rejected'::text; oks := oks || ok; notes := notes || coalesce(s, 'call was allowed');

    -- Nobody else can reach the limiter ---------------------------------
    foreach s in array array['anon', 'authenticated'] loop
      perform set_config('role', s, true);
      ok := false; begin
        perform public.rate_limit_hit(b, 1000, 60);
      exception when insufficient_privilege then ok := true; end;
      names := names || (s || ' cannot call rate_limit_hit'); oks := oks || ok; notes := notes || 'execute check'::text;
      ok := false; begin
        select count(*) into n from public.rate_limits;
      exception when insufficient_privilege then ok := true; end;
      names := names || (s || ' cannot read rate_limits'); oks := oks || ok; notes := notes || 'select check'::text;
      ok := false; begin
        delete from public.rate_limits where bucket = b;
      exception when insufficient_privilege then ok := true; end;
      names := names || (s || ' cannot reset a counter'); oks := oks || ok; notes := notes || 'delete check'::text;
    end loop;

    raise exception 'ROLLBACK_FIXTURES';
  exception when others then
    perform set_config('role', 'none', true);
    if sqlerrm <> 'ROLLBACK_FIXTURES' then
      names := names || 'TEST RUN ABORTED'::text; oks := oks || false; notes := notes || sqlerrm;
    end if;
  end;
  return query select names[i], oks[i], notes[i] from generate_subscripts(names, 1) i;
end $fn$;

select * from pg_temp.rate_limit_tests();
