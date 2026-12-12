-- Timed missions.
--
--   * A location can be marked "timed": the control room enters a reading time and a mission time
--     (seconds). Untimed locations behave exactly as before (no limit).
--   * The mission "starts" when the served team reveals its challenge. player_start_mission records,
--     on the team's state row, when it started and the two deadlines (reading ends, mission ends).
--     The deadlines are computed on the server from the location's timing at that moment, so editing
--     the location later never moves a running timer. Calling it again changes nothing.
--   * player_state and volunteer_state send the deadlines together with the server's own clock
--     (server_now), so phones with a wrong clock still count down correctly.
--   * Nothing here needs a scheduler: "reading" / "mission" / "time is up" are derived on the client
--     from the deadlines. The volunteer still decides when to complete the stage.
--
-- The player_state change that carries the timing (and the skip and wait-time changes of the next
-- migrations) is in 0030, so that function is redefined once.

alter table location_secrets
  add column timed           boolean not null default false,
  add column reading_seconds int     not null default 0,
  add column mission_seconds int     not null default 0,
  add constraint location_secrets_timing_check check (
    reading_seconds between 0 and 7200
    and mission_seconds between 0 and 14400
    and (not timed or mission_seconds > 0));

alter table team_location_state
  add column mission_started_at timestamptz,
  add column reading_ends_at    timestamptz,
  add column mission_ends_at    timestamptz;

-- ---------------------------------------------------------------------------------------------
-- The team reveals its challenge: the clock starts (once)
-- ---------------------------------------------------------------------------------------------
create or replace function player_start_mission(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_team teams; v_st team_location_state; v_sec location_secrets; v_start timestamptz;
begin
  v_team := lock_team(p_token);
  perform assert_not_frozen(v_team);

  select * into v_st from team_location_state
   where team_id = v_team.id and status = 'serving' for update;
  if not found then
    raise exception 'Your team is not being served right now';
  end if;

  select * into v_sec from location_secrets where location_id = v_st.location_id;
  if not coalesce(v_sec.timed, false) then
    -- untimed mission: nothing is recorded
    return jsonb_build_object('timed', false, 'server_now', now());
  end if;

  -- idempotent: revealing twice (another teammate, a reopened page) never restarts the clock
  if v_st.mission_started_at is null then
    v_start := now();
    update team_location_state
       set mission_started_at = v_start,
           reading_ends_at = v_start + make_interval(secs => v_sec.reading_seconds),
           mission_ends_at = v_start + make_interval(secs => v_sec.reading_seconds + v_sec.mission_seconds),
           updated_at = now()
     where id = v_st.id
     returning * into v_st;
  end if;

  return jsonb_build_object(
    'timed', true,
    'started_at', v_st.mission_started_at,
    'reading_ends_at', v_st.reading_ends_at,
    'mission_ends_at', v_st.mission_ends_at,
    'server_now', now());
end $$;

grant execute on function player_start_mission(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- volunteer_serve (was 0023): serving a team starts it with a fresh, unstarted clock
-- ---------------------------------------------------------------------------------------------
create or replace function volunteer_serve(p_token uuid, p_team uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v volunteers; v_loc locations; v_st team_location_state; v_pos double precision;
begin
  v := volunteer_ctx(p_token);
  v_loc := volunteer_live_location(v);
  select * into v_st from team_location_state
  where team_id = p_team and location_id = v_loc.id and status in ('heading', 'reached') for update;
  if not found then
    raise exception 'That team is not waiting at your location';
  end if;
  -- a team on its way cannot be served until it has reached and joined the queue
  if v_st.status <> 'reached' then
    raise exception 'That team has not reached your location yet';
  end if;
  if (select frozen from teams where id = p_team) then
    raise exception 'That team is frozen by the control room';
  end if;
  if not v_st.priority and exists (
    select 1 from team_location_state o join teams ot on ot.id = o.team_id
    where o.location_id = v_loc.id and o.status = 'reached' and o.priority and not ot.frozen
  ) then
    raise exception 'A team skipped the queue and must be served next';
  end if;
  -- only the team at the front of the line may be served: A is served, then B, then C
  if exists (
    select 1 from team_location_state o join teams ot on ot.id = o.team_id
    where o.location_id = v_loc.id and o.status = 'reached' and not ot.frozen and o.id <> v_st.id
      and (o.priority = v_st.priority and coalesce(o.queue_pos, 0) < coalesce(v_st.queue_pos, 0))
  ) then
    raise exception 'Serve the team ahead in the queue first';
  end if;
  v_pos := coalesce(v_st.queue_pos, 0);
  update team_location_state
     set status = 'serving', serving_at = now(), queue_pos = v_pos,
         reached_at = coalesce(reached_at, now()), help_requested = false,
         mission_started_at = null, reading_ends_at = null, mission_ends_at = null,
         updated_at = now()
   where id = v_st.id;
  perform push_notification(v_loc.event_id, 'team', p_team, null, 'info', 'serving',
    'The volunteer is ready for you',
    'Your team is being served. Reveal your challenge to begin.');
end $$;

-- ---------------------------------------------------------------------------------------------
-- volunteer_state (was 0019): the location's timing, each team's deadlines, and the server clock
-- ---------------------------------------------------------------------------------------------
create or replace function volunteer_state(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v volunteers; v_loc locations; v_sec location_secrets; v_cl clusters;
begin
  v := volunteer_ctx(p_token);
  perform tick_freezes();
  begin
    v_loc := volunteer_live_location(v);
  exception when others then
    return jsonb_build_object(
      'volunteer', jsonb_build_object('id', v.id, 'name', v.name), 'location', null);
  end;
  select * into v_sec from location_secrets where location_id = v_loc.id;
  select * into v_cl from clusters where id = v_loc.cluster_id;

  return jsonb_build_object(
    'server_now', now(),
    'volunteer', jsonb_build_object('id', v.id, 'name', v.name),
    'location', jsonb_build_object(
      'id', v_loc.id, 'name', v_loc.name, 'map_url', v_loc.map_url,
      'overloaded', v_loc.overloaded, 'cluster_name', v_cl.name,
      'mission_title', v_sec.mission_title, 'mission_details', v_sec.mission_details,
      'expected_minutes', v_sec.expected_minutes, 'max_points', v_sec.max_points,
      'timed', coalesce(v_sec.timed, false),
      'reading_seconds', coalesce(v_sec.reading_seconds, 0),
      'mission_seconds', coalesce(v_sec.mission_seconds, 0),
      'death_eater_tasks', coalesce((
        select jsonb_agg(jsonb_build_object('id', d.id, 'title', d.title, 'description', d.description)
                         order by d.created_at, d.title)
        from death_eater_tasks d where d.location_id = v_loc.id), '[]'::jsonb)),
    'teams', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'state_id', s.id, 'team_id', t.id, 'name', t.name, 'status', s.status,
          'queue_pos', s.queue_pos, 'heading_at', s.heading_at, 'reached_at', s.reached_at,
          'serving_at', s.serving_at, 'help_requested', s.help_requested, 'frozen', t.frozen,
          'freeze_until', t.freeze_until, 'priority', s.priority,
          'mission_started_at', s.mission_started_at,
          'reading_ends_at', s.reading_ends_at,
          'mission_ends_at', s.mission_ends_at,
          'death_eater', (select de.name from death_eaters de where de.team_id = t.id))
        order by case when s.status = 'serving' then 0
                      when s.status = 'reached' and not t.frozen then 1
                      when s.status = 'reached' then 2
                      else 3 end,
                 s.queue_pos, s.heading_at), '[]'::jsonb)
      from team_location_state s join teams t on t.id = s.team_id
      where s.location_id = v_loc.id and s.status in ('heading', 'reached', 'serving')),
    'completed', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'team_id', c.team_id, 'name', c.name, 'points', c.points_awarded, 'at', c.completed_at)
        order by c.completed_at desc), '[]'::jsonb)
      from (
        select s.team_id, t.name, s.points_awarded, s.completed_at
        from team_location_state s join teams t on t.id = s.team_id
        where s.location_id = v_loc.id and s.status = 'completed'
        order by s.completed_at desc limit 12
      ) c),
    'notifications', (
      select coalesce(jsonb_agg(n.j order by n.id desc), '[]'::jsonb)
      from (
        select id, jsonb_build_object(
          'id', id, 'mood', mood, 'kind', kind, 'title', title, 'body', body,
          'created_at', created_at, 'data', data) as j
        from notifications
        where audience = 'location' and location_id = v_loc.id
        order by id desc limit 40
      ) n)
  );
end $$;
