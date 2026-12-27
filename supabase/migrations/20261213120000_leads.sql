-- Enquiries from the public site (demo, sample, footer, contact). Rows are written only by the
-- "lead" server function with the service role; nobody can insert through the Data API.
-- Merstra admins can read them. The caller's IP is never stored, only a salted hash.

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('demo', 'sample', 'footer', 'contact')),
  full_name text check (length(full_name) <= 200),
  work_email text not null check (length(work_email) <= 254 and work_email = lower(work_email)),
  organisation text check (length(organisation) <= 200),
  role text check (length(role) <= 200),
  org_type text check (length(org_type) <= 100),
  country text check (length(country) <= 100),
  volume text check (length(volume) <= 100),
  message text check (length(message) <= 5000),
  language text check (length(language) <= 35),
  utm jsonb not null default '{}'::jsonb check (jsonb_typeof(utm) = 'object'),
  consent_version text not null,
  consent_at timestamptz not null,
  status text not null default 'new',
  crm_contact_id text,
  ip_hash text
);

-- Duplicate check: same email and kind within 24 hours.
create index leads_email_kind_created_idx on public.leads (work_email, kind, created_at desc);
create index leads_created_idx on public.leads (created_at desc);

alter table public.leads enable row level security;

revoke all on public.leads from public, anon, authenticated;
grant select on public.leads to authenticated;
grant select, insert, update, delete on public.leads to service_role;

-- Only Merstra admins can read leads. There is no insert, update or delete policy for anyone:
-- anonymous and signed-in users cannot write here.
create policy leads_select_admin on public.leads for select to authenticated
  using ((select public.is_merstra_admin()));
