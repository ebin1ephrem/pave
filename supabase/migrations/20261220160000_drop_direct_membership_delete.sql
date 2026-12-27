-- Founders are removed only through public.remove_founder (20261220150000_remove_founder.sql),
-- which keeps at least one founder per startup, skips unsent invitations and records a
-- remove_founder event. This takes away the direct way round it: the delete policy and the
-- delete privilege for signed-in and signed-out callers. service_role and postgres keep theirs.
--
-- Still working, unchanged: remove_founder (security definer, runs as the table owner), and the
-- cascades when a startup (startup_members.startup_id) or an account (startup_members.user_id,
-- and the profiles link) is deleted. Foreign-key cascades do not need the caller's delete right.

drop policy startup_members_delete on public.startup_members;
revoke delete on public.startup_members from authenticated, anon;
