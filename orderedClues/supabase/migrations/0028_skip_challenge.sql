-- "Skip the challenge".
--
--   * Some stages have no volunteer: teams are briefed about them separately. After marking "we are
--     going", a team can instead choose "Skip the challenge". It costs no points, but the location is
--     then sealed for that team for good: its clue, hints and mission are never sent to it again and
--     the server refuses any attempt (a skipped location counts as finished, so the next clue opens
--     exactly as it does after any other skip).
--   * team_location_state.skip_kind tells the two kinds of skip apart:
--       'challenge'  the team skipped it itself with "Skip the challenge" (this migration)
--       'clue'       it was skipped to open a later sealed clue (player_skip_unlock, costs points)
--     Skipped rows that existed before this migration are 'clue'.
--   * The control room lists every skipped challenge and can unlock one for the team again with
--     admin_unlock_skipped, deducting the points it enters. The location returns as an open
--     ("unsealed") clue, whatever its lock settings.
--
-- player_state (sealing the clue, hints and mission of a skipped challenge) is redefined in 0030.

alter table team_location_state
  add column skip_kind text check (skip_kind in ('challenge', 'clue')),
  add column skipped_at timestamptz;

update team_location_state
   set skip_kind = 'clue', skipped_at = updated_at
 where status = 'skipped';

-- an unlock by the control room is recorded like the other two ways of opening a clue
alter table team_location_state drop constraint if exists team_location_state_unlocked_by_check;
alter table team_location_state
  add constraint team_location_state_unlocked_by_check check (unlocked_by in ('power', 'skip', 'admin'));

create index tls_skipped on team_location_state (event_id) where status = 'skipped';

-- ---------------------------------------------------------------------------------------------
-- Player: skip the challenge (only while heading to it)
-- ---------------------------------------------------------------------------------------------
create or replace function player_skip_challenge(p_token uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_team teams; v_st team_location_state; v_loc locations; v_rn int;
begin
  v_team := lock_team(p_token);
  perform assert_not_frozen(v_team);

  select * into v_st from team_location_state
   where team_id = v_team.id and status = 'heading' for update;
  if not found then
    raise exception 'A challenge can only be skipped while your team is on its way to it';
  end if;
  select * into v_loc from locations where id = v_st.location_id;
  select count(*) into v_rn from locations z
   where z.cluster_id = v_loc.cluster_id and z.position <= v_loc.position;

  -- the row leaves "heading", so it drops out of the volunteer's "on the way" list and of the
  -- control room's queues; nothing of the trip is kept
  update team_location_state
     set status = 'skipped', skip_kind = 'challenge', skipped_at = now(),
         queue_pos = null, heading_at = null, reached_at = null, serving_at = null,
         help_requested = false, updated_at = now()
   where id = v_st.id;

  -- an arrival check that was still open can no longer pass
  update reach_checks set status = 'failed'
   where team_id = v_team.id and location_id = v_loc.id and status = 'pending';

  perform push_notification(v_team.event_id, 'location', null, v_loc.id, 'info', 'left',
    v_team.name || ' skipped', v_team.name || ' chose to skip this challenge and is no longer coming.',
    jsonb_build_object('team_id', v_team.id));
  perform push_notification(v_team.event_id, 'admin', v_team.id, v_loc.id, 'warning', 'challenge_skipped',
    v_team.name || ' skipped a challenge',
    v_team.name || ' skipped Clue ' || v_rn || ' (' || v_loc.name || '). It is sealed for them. '
      || 'If a volunteer was meant to be there, you can unlock it for the team in the Control Room.',
    jsonb_build_object('team_id', v_team.id, 'team_name', v_team.name, 'location_id', v_loc.id));
  perform push_notification(v_team.event_id, 'team', v_team.id, null, 'warning', 'skip',
    'Challenge skipped',
    'Clue ' || v_rn || ' is now sealed. Its clue and mission can never be opened again.');
end $$;

grant execute on function player_skip_challenge(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Control room: unlock a skipped location for a team, deducting points
-- ---------------------------------------------------------------------------------------------
create or replace function admin_unlock_skipped(p_team uuid, p_location uuid, p_points int) returns void
language plpgsql security definer set search_path = public as $$
declare v_st team_location_state; v_team teams; v_loc locations; v_rn int;
begin
  perform assert_admin();
  if p_points is null or p_points < 0 or p_points > 100000 then
    raise exception 'Enter the points to deduct: a whole number, 0 or more';
  end if;

  select * into v_st from team_location_state
   where team_id = p_team and location_id = p_location and status = 'skipped' for update;
  if not found then
    raise exception 'That location is not skipped by this team';
  end if;
  select * into v_team from teams where id = p_team;
  select * into v_loc from locations where id = p_location;
  select count(*) into v_rn from locations z
   where z.cluster_id = v_loc.cluster_id and z.position <= v_loc.position;

  -- back to an open clue the team can head to. unlocked_by keeps it open even if the team leaves
  -- again, whatever the location's own lock settings are.
  update team_location_state
     set status = 'unlocked', unlocked_by = 'admin', skip_kind = null, skipped_at = null,
         queue_pos = null, heading_at = null, reached_at = null, serving_at = null,
         help_requested = false, updated_at = now()
   where id = v_st.id;

  if p_points > 0 then
    perform add_points(p_team, -p_points, 'unlock_skipped',
      'Unlocked skipped challenge: Clue ' || v_rn, 'control room');
  end if;

  perform push_notification(v_team.event_id, 'team', p_team, null, 'info', 'unlocked',
    'Challenge unlocked',
    'The control room reopened Clue ' || v_rn || ' for your team.'
      || case when p_points > 0 then ' ' || p_points || ' points were deducted.' else '' end);
end $$;

revoke execute on function admin_unlock_skipped(uuid, uuid, int) from public, anon;
grant execute on function admin_unlock_skipped(uuid, uuid, int) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- player_skip_unlock (was 0025): the clues it skips are marked skip_kind = 'clue'
-- ---------------------------------------------------------------------------------------------
create or replace function player_skip_unlock(p_token uuid, p_location uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_team teams; v_loc locations; v_pen int; v_n int := 0; r record; v_rn int;
begin
  v_team := lock_team(p_token);
  perform assert_not_frozen(v_team);

  select l.* into v_loc
  from locations l join clusters c on c.id = l.cluster_id
  where l.id = p_location and l.event_id = v_team.event_id and c.is_active;
  if not found then raise exception 'That location is not part of the active cluster'; end if;
  if not v_loc.allow_skip_unlock then
    raise exception 'This clue cannot be opened by skipping';
  end if;
  if location_access(v_team.id, v_loc.id) <> 'locked' then
    raise exception 'This clue is not sealed';
  end if;
  if exists (select 1 from team_location_state
             where team_id = v_team.id and status in ('heading', 'reached', 'serving')) then
    raise exception 'Finish or leave your current quest first';
  end if;

  v_pen := setting_int(v_team.event_id, 'skip_penalty', 40);

  for r in
    select pl.id, pl.position
    from locations pl
    where pl.cluster_id = v_loc.cluster_id and pl.position < v_loc.position
      and not exists (
        select 1 from team_location_state x
        where x.team_id = v_team.id and x.location_id = pl.id and x.status in ('completed', 'skipped'))
    order by pl.position
  loop
    select count(*) into v_rn from locations z
     where z.cluster_id = v_loc.cluster_id and z.position <= r.position;
    insert into team_location_state (event_id, team_id, location_id, status, skip_kind, skipped_at)
    values (v_team.event_id, v_team.id, r.id, 'skipped', 'clue', now())
    on conflict (team_id, location_id) do update
      set status = 'skipped', skip_kind = 'clue', skipped_at = now(), updated_at = now();
    perform add_points(v_team.id, -v_pen, 'skip', 'Skipped Clue ' || v_rn);
    v_n := v_n + 1;
  end loop;

  if v_n = 0 then
    raise exception 'Nothing to skip';
  end if;

  insert into team_location_state (event_id, team_id, location_id, status, unlocked_by)
  values (v_team.event_id, v_team.id, v_loc.id, 'unlocked', 'skip')
  on conflict (team_id, location_id) do update
    set status = 'unlocked', unlocked_by = 'skip', updated_at = now();

  perform push_notification(v_team.event_id, 'team', v_team.id, null, 'warning', 'skip',
    'Clues skipped',
    v_n || ' clue(s) skipped. ' || (v_n * v_pen) || ' points deducted. Skipped clues cannot be attempted again.');
  return v_n;
end $$;
