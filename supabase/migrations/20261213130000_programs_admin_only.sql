-- Only the PAVE super admin (Merstra admin) creates or deletes programs.
--
-- Before (baseline): insert, update and delete were open to Merstra admins and the tenant's
-- customer admins.
-- After:
--   insert, delete: Merstra admins only.
--   update: Merstra admins, and the people who manage that program. manages_program(id) is true
--   for the program's assigned managers and for its tenant's customer admins, so customer admins
--   keep the update right they had, and assigned managers gain it for their own programs only.
-- No other policy changes.

alter policy programs_insert on public.programs
  with check ((select public.is_merstra_admin()));

alter policy programs_update on public.programs
  using ((select public.is_merstra_admin()) or public.manages_program(id))
  with check ((select public.is_merstra_admin()) or public.manages_program(id));

alter policy programs_delete on public.programs
  using ((select public.is_merstra_admin()));
