-- Explicit privileges for the Supabase API roles.
--
-- Newer Supabase projects no longer grant access to tables and functions you create in the public
-- schema, so without this the control room fails with "permission denied for table events"
-- (42501). Row level security (0001 onwards) still decides which rows an admin may touch; this only
-- lets the roles reach the tables at all. Safe to run more than once.
--
--   authenticated (control-room admins): tables, views and sequences. Row level security allows them everything.
--   anon (players and volunteers): no table access at all. They only call the RPC functions below.

grant usage on schema public to anon, authenticated;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- tables and sequences added later get the same treatment
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;

-- RPC functions: open them all, then close the ones that must stay internal or admin-only
grant execute on all functions in schema public to anon, authenticated;

do $$
declare r record;
begin
  -- internal helpers: only other (security definer) functions may call these
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = any (array[
        'active_event_id', 'member_ctx', 'lock_team', 'assert_not_frozen', 'team_points',
        'setting_int', 'push_notification', 'add_points', 'location_access', 'ranking_json',
        'mark_team_reached', 'release_attempt', 'volunteer_ctx', 'volunteer_live_location',
        'evaluate_reach_check', 'map_ping', 'fuzz_position', 'activate_freeze',
        'activate_pending_freeze', 'tick_freezes', 'broadcast_change', 'seed_event_powers',
        'clear_priority'
      ])
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.sig);
  end loop;

  -- control-room functions: signed-in admins only (each one also checks assert_admin())
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'admin\_%'
  loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated', r.sig);
  end loop;
end $$;
