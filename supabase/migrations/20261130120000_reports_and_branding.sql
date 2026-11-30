-- Prompt 7: generated Venture Progression Profiles and cohort summaries, stored against the
-- checkpoint, plus an optional tenant logo for co-branding the cover.

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^VPP-[0-9]{4}-[A-Z0-9]{6}$'),
  kind text not null check (kind in ('startup', 'cohort')),
  program_id uuid not null references public.programs (id) on delete cascade,
  enrollment_id uuid references public.enrollments (id) on delete cascade,
  checkpoint_type public.checkpoint_type not null,
  storage_path text not null,
  file_name text not null,
  generated_by uuid references auth.users (id) on delete set null default auth.uid(),
  generated_at timestamptz not null default now(),
  check ((kind = 'startup') = (enrollment_id is not null))
);
create index reports_program_idx on public.reports (program_id, checkpoint_type, generated_at desc);

alter table public.reports enable row level security;
create policy reports_select on public.reports for select to authenticated
  using (public.is_merstra_admin() or public.manages_program(program_id)
         or (enrollment_id is not null and public.is_enrollment_founder(enrollment_id)));
create policy reports_insert on public.reports for insert to authenticated
  with check (
    public.manages_program(program_id)
    and generated_by = (select auth.uid())
    and (enrollment_id is null
         or exists (select 1 from public.enrollments e where e.id = enrollment_id and e.program_id = reports.program_id))
    and split_part(storage_path, '/', 1) = program_id::text
  );
create policy reports_delete on public.reports for delete to authenticated
  using (public.manages_program(program_id));
revoke update on public.reports from authenticated;
revoke all on public.reports from anon;
create trigger reports_audit after insert or delete on public.reports for each row execute function public.write_audit_log();

-- Files live at {program_id}/{enrollment_id or "cohort"}/{code}.pdf
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('reports', 'reports', false, 20971520, array['application/pdf'])
on conflict (id) do nothing;

create function public.report_path_readable(_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when split_part(_path, '/', 1) !~ '^[0-9a-f-]{36}$' then false
    else public.is_merstra_admin()
      or public.manages_program(split_part(_path, '/', 1)::uuid)
      or (split_part(_path, '/', 2) ~ '^[0-9a-f-]{36}$'
          and public.is_enrollment_founder(split_part(_path, '/', 2)::uuid)
          and exists (select 1 from public.enrollments e
                      where e.id = split_part(_path, '/', 2)::uuid and e.program_id = split_part(_path, '/', 1)::uuid))
  end;
$$;

create policy reports_files_select on storage.objects for select to authenticated
  using (bucket_id = 'reports' and public.report_path_readable(name));
create policy reports_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'reports' and split_part(name, '/', 1) ~ '^[0-9a-f-]{36}$'
              and public.manages_program(split_part(name, '/', 1)::uuid));
create policy reports_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'reports' and split_part(name, '/', 1) ~ '^[0-9a-f-]{36}$'
         and public.manages_program(split_part(name, '/', 1)::uuid));

-- Tenant logo at {tenant_id}/logo.png or .jpg, set by the tenant's administrators.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('branding', 'branding', false, 1048576, array['image/png', 'image/jpeg'])
on conflict (id) do nothing;

create function public.branding_tenant(_path text) returns uuid
language sql immutable set search_path = '' as $$
  select case when split_part(_path, '/', 1) ~ '^[0-9a-f-]{36}$' and split_part(_path, '/', 2) ~ '^logo\.(png|jpg)$'
              then split_part(_path, '/', 1)::uuid end;
$$;

create policy branding_select on storage.objects for select to authenticated
  using (bucket_id = 'branding' and (public.is_merstra_admin() or public.is_tenant_member(public.branding_tenant(name))));
create policy branding_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'branding' and public.is_tenant_admin(public.branding_tenant(name)));
create policy branding_update on storage.objects for update to authenticated
  using (bucket_id = 'branding' and public.is_tenant_admin(public.branding_tenant(name)))
  with check (bucket_id = 'branding' and public.is_tenant_admin(public.branding_tenant(name)));
create policy branding_delete on storage.objects for delete to authenticated
  using (bucket_id = 'branding' and public.is_tenant_admin(public.branding_tenant(name)));

revoke execute on function public.report_path_readable(text), public.branding_tenant(text) from public, anon;
grant execute on function public.report_path_readable(text), public.branding_tenant(text) to authenticated, service_role;
