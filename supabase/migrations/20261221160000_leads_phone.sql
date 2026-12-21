-- Optional phone or WhatsApp number on public-site enquiries (the demo form and contact messages).
-- Additive only: one nullable column with a length limit. Existing rows keep phone null.
-- The lead function checks the format (6 to 20 characters: digits, spaces, +, - and brackets);
-- the table only caps the length, so a later change to that check needs no migration.
--
-- Reading stays admin-only: the existing table-level grants and the leads_select_admin policy cover
-- the new column, and nobody but the service role can write. The number is never sent to the CRM.

alter table public.leads
  add column phone text
    constraint leads_phone_length_check check (length(phone) <= 30);
