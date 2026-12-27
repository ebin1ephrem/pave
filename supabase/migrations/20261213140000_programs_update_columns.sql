-- Narrow what anyone signed in can change on a program.
--
-- The programs_update policy (20261213130000) decides WHICH rows a user may update: Merstra
-- admins any, and people who manage the program their own. This migration decides WHICH COLUMNS:
-- through the API, signed-in users may change only name, start_date, end_date and sector_tags.
-- tenant_id, status, id and the timestamps are closed to them, Merstra admins included.
--
-- Merstra admins change status (and anything else) through public.admin_update_program, which
-- checks is_merstra_admin() itself. The column grant stays narrow; it is not widened for admins.

revoke update on public.programs from authenticated;
grant update (name, start_date, end_date, sector_tags) on public.programs to authenticated;

-- Updates one program as a Merstra admin. _changes is a JSON object holding only the columns to
-- change, from: name, start_date, end_date, sector_tags, status, tenant_id. A key that is present
-- is applied (null clears a nullable column); a missing key is left alone. Table constraints still
-- apply: a program with enrollments cannot move tenant, because enrollments reference
-- (program_id, tenant_id).
create function public.admin_update_program(_program uuid, _changes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _unknown text[];
  _found boolean;
begin
  if not coalesce(public.is_merstra_admin(), false) then
    raise exception 'Only a Merstra admin can change this program.' using errcode = '42501';
  end if;
  if _changes is null or jsonb_typeof(_changes) <> 'object' then
    raise exception 'admin_update_program: _changes must be a JSON object' using errcode = '22023';
  end if;
  select array_agg(k) into _unknown
  from jsonb_object_keys(_changes) k
  where k not in ('name', 'start_date', 'end_date', 'sector_tags', 'status', 'tenant_id');
  if _unknown is not null then
    raise exception 'admin_update_program: cannot change %', array_to_string(_unknown, ', ') using errcode = '22023';
  end if;

  update public.programs p set
    name        = case when _changes ? 'name'        then _changes ->> 'name'                                   else p.name end,
    start_date  = case when _changes ? 'start_date'  then (_changes ->> 'start_date')::date                     else p.start_date end,
    end_date    = case when _changes ? 'end_date'    then (_changes ->> 'end_date')::date                       else p.end_date end,
    sector_tags = case when _changes ? 'sector_tags'
                       then coalesce(array(select jsonb_array_elements_text(_changes -> 'sector_tags')), '{}')
                       else p.sector_tags end,
    status      = case when _changes ? 'status'      then (_changes ->> 'status')::public.program_status         else p.status end,
    tenant_id   = case when _changes ? 'tenant_id'   then (_changes ->> 'tenant_id')::uuid                      else p.tenant_id end,
    updated_at  = now()
  where p.id = _program
  returning true into _found;

  if _found is null then
    raise exception 'admin_update_program: program % not found', _program using errcode = 'P0002';
  end if;
end $$;

revoke execute on function public.admin_update_program(uuid, jsonb) from public, anon;
grant execute on function public.admin_update_program(uuid, jsonb) to authenticated, service_role;
