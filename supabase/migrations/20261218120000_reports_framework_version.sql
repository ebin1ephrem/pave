-- Stored profiles are never lost (docs/version-retention-spec.md section 3).
--
-- 1. Every report row records the framework version the profile was made under. Existing rows
--    were all made under version 1. New rows must carry a version: there is no default, so an
--    insert that leaves it out fails instead of being labelled with a guess.
-- 2. Only a Merstra admin can delete a stored profile, row or file.
--    Before: reports_delete and reports_files_delete allowed anyone who manages the program
--    (its managers and the tenant's customer admins).
-- 3. A program or an enrollment with stored profiles cannot be deleted, by anyone. Before, both
--    cascaded to reports and left the PDF files in storage. Deleting a startup or a tenant
--    reaches these rows through the same cascades, so it is refused the same way. A Merstra admin
--    deletes the profiles first (the app removes each row and its file), then the program.
-- Insert and select are unchanged.

-- 1. Framework version ----------------------------------------------------------------------------
alter table public.reports add column framework_version text;
update public.reports set framework_version = '1' where framework_version is null;
alter table public.reports
  alter column framework_version set not null,
  add constraint reports_framework_version_format check (framework_version ~ '^[0-9]+(\.[0-9]+)*$');

-- 2. Deleting a profile: Merstra admin only -----------------------------------------------------
alter policy reports_delete on public.reports
  using ((select public.is_merstra_admin()));

alter policy reports_files_delete on storage.objects
  using (bucket_id = 'reports' and split_part(name, '/', 1) ~ '^[0-9a-f-]{36}$'
         and (select public.is_merstra_admin()));

-- 3. No program or enrollment with stored profiles can be deleted ---------------------------------
-- Security definer so the count sees every report, whatever the caller may read. A cascaded delete
-- (from a tenant, program or startup) fires these row triggers too.
create function public.refuse_delete_with_profiles() returns trigger
language plpgsql security definer set search_path = '' as $$
declare _n int;
begin
  if tg_table_name = 'programs' then
    select count(*) into _n from public.reports where program_id = old.id;
    if _n > 0 then
      raise exception using
        errcode = 'restrict_violation',
        message = format('This program has %s stored profile%s. A Merstra admin must delete %s on the Profiles page before the program can be deleted.',
                         _n, case when _n = 1 then '' else 's' end, case when _n = 1 then 'it' else 'them' end);
    end if;
  else
    select count(*) into _n from public.reports where enrollment_id = old.id;
    if _n > 0 then
      raise exception using
        errcode = 'restrict_violation',
        message = format('This startup has %s stored profile%s in this program. A Merstra admin must delete %s on the Profiles page before the startup or its enrollment can be deleted.',
                         _n, case when _n = 1 then '' else 's' end, case when _n = 1 then 'it' else 'them' end);
    end if;
  end if;
  return old;
end $$;
revoke execute on function public.refuse_delete_with_profiles() from public, anon, authenticated;

create trigger programs_keep_profiles before delete on public.programs
  for each row execute function public.refuse_delete_with_profiles();
create trigger enrollments_keep_profiles before delete on public.enrollments
  for each row execute function public.refuse_delete_with_profiles();
