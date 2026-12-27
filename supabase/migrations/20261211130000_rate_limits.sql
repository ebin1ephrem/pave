-- A small fixed-window rate limiter for the "pave" server function.
-- Buckets are opaque keys built by the function, e.g. 'invite:user:<uuid>' or 'public:ip:<sha256>'.
-- Raw IP addresses are never stored: the function hashes them with a salt first.
-- Only the service role (the server function) can reach the table or the function.

create table public.rate_limits (
  bucket text not null check (length(bucket) <= 200),
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (bucket, window_start)
);
create index rate_limits_window_start_idx on public.rate_limits (window_start);

alter table public.rate_limits enable row level security;
-- No policies: nobody but the service role (which bypasses RLS) sees a row.
revoke all on public.rate_limits from public, anon, authenticated;
grant select, insert, update, delete on public.rate_limits to service_role;

-- Counts one hit against _bucket in the current window of _window_seconds and says whether it is
-- still within _limit. The upsert is atomic, so concurrent calls cannot both slip under the limit.
create function public.rate_limit_hit(_bucket text, _limit integer, _window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  _start timestamptz;
  _hits integer;
begin
  if _bucket is null or _limit is null or _limit < 1 or _window_seconds is null or _window_seconds < 1 then
    raise exception 'rate_limit_hit: invalid arguments';
  end if;
  _start := to_timestamp(floor(extract(epoch from now()) / _window_seconds) * _window_seconds);

  insert into public.rate_limits as r (bucket, window_start, hits)
  values (_bucket, _start, 1)
  on conflict (bucket, window_start) do update set hits = r.hits + 1
  returning r.hits into _hits;

  -- Housekeeping on about 1 call in 100: drop windows older than a day.
  if random() < 0.01 then
    delete from public.rate_limits where window_start < now() - interval '1 day';
  end if;

  return _hits <= _limit;
end $$;

revoke execute on function public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, integer, integer) to service_role;
