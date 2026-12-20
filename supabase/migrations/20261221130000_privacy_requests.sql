-- Privacy requests from the public site (/privacy-request): a new kind of lead, written only by
-- the "lead" server function with the service role, like every other lead.
--  * leads.kind also allows 'privacy_request'.
--  * request_type says what the person asks for. It is required on privacy_request rows and must
--    stay empty on every other kind, so existing leads pass unchanged.
--  * handled_at is set by staff once the request is dealt with (no function or screen for it yet).
-- Reading stays admin-only: the existing leads_select_admin policy and grants cover the new columns.
-- Existing rows are not changed.

alter table public.leads drop constraint leads_kind_check;
alter table public.leads
  add constraint leads_kind_check check (kind in ('demo', 'sample', 'footer', 'contact', 'privacy_request'));

alter table public.leads
  add column request_type text
    constraint leads_request_type_check
    check (request_type in ('access', 'correct', 'download', 'delete', 'withdraw_consent')),
  add column handled_at timestamptz;

-- A request type exactly when the lead is a privacy request.
alter table public.leads
  add constraint leads_request_type_kind_check
    check ((kind = 'privacy_request') = (request_type is not null));

comment on column public.leads.request_type is
  'Privacy requests only: access, correct, download, delete or withdraw_consent.';
comment on column public.leads.handled_at is
  'When Merstra staff finished handling the request. Null while it is open.';
