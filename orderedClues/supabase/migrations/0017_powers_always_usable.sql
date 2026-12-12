-- Powers (and the standing reveal) can be used at any time, even while the team's portal is blocked
-- by a freeze, the queue or a challenge. The freeze check is removed from those functions only;
-- moving about, heading to a clue, reaching, hints and skipping still refuse a frozen team.

create or replace function player_use_early_unlock(p_token uuid, p_location uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_team teams; v_loc locations; v_tp team_powers;
begin
  v_team := lock_team(p_token);

  select l.* into v_loc
  from locations l join clusters c on c.id = l.cluster_id
  where l.id = p_location and l.event_id = v_team.event_id and c.is_active;
  if not found then raise exception 'That location is not part of the active cluster'; end if;
  if not v_loc.allow_power_unlock then
    raise exception 'This clue cannot be unlocked with a power';
  end if;
  if location_access(v_team.id, v_loc.id) <> 'locked' then
    raise exception 'This clue is not sealed';
  end if;

  select tp.* into v_tp
  from team_powers tp join powers p on p.id = tp.power_id
  where tp.team_id = v_team.id and p.key = 'early_unlock' and tp.uses_left > 0
  order by tp.created_at limit 1
  for update of tp;
  if not found then
    raise exception 'Your team has no Early Unlock left';
  end if;
  update team_powers set uses_left = uses_left - 1 where id = v_tp.id;

  insert into team_location_state (event_id, team_id, location_id, status, unlocked_by)
  values (v_team.event_id, v_team.id, v_loc.id, 'unlocked', 'power')
  on conflict (team_id, location_id) do update
    set status = 'unlocked', unlocked_by = 'power', updated_at = now();
end $$;

create or replace function player_snatch_begin(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_team teams; v_sn snatches; v_tp team_powers;
begin
  v_team := lock_team(p_token);

  select * into v_sn from snatches where team_id = v_team.id and status = 'pending' limit 1;
  if not found then
    select tp.* into v_tp
    from team_powers tp join powers p on p.id = tp.power_id
    where tp.team_id = v_team.id and p.key = 'snatch' and tp.uses_left > 0
    order by tp.created_at limit 1
    for update of tp;
    if not found then
      raise exception 'Your team has no Snatch power left';
    end if;
    update team_powers set uses_left = uses_left - 1 where id = v_tp.id;
    insert into snatches (event_id, team_id) values (v_team.event_id, v_team.id) returning * into v_sn;
  end if;

  return jsonb_build_object(
    'snatch_id', v_sn.id,
    'leaderboard', ranking_json(v_team.event_id, v_team.id),
    'targets', (
      select coalesce(jsonb_agg(jsonb_build_object('team_id', t.id, 'name', t.name) order by random()), '[]'::jsonb)
      from teams t where t.event_id = v_team.event_id and t.id <> v_team.id),
    'total', setting_int(v_team.event_id, 'snatch_total', 100),
    'max_per_team', setting_int(v_team.event_id, 'snatch_max_per_team', 50)
  );
end $$;

create or replace function player_snatch_submit(p_token uuid, p_snatch uuid, p_alloc jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_team teams; v_sn snatches; v_total int := 0; v_cap int; v_max int; v_gained int := 0;
  v_tid uuid; v_amt int; v_actual int; v_target_pts int;
begin
  v_team := lock_team(p_token);
  select * into v_sn from snatches
  where id = p_snatch and team_id = v_team.id and status = 'pending' for update;
  if not found then
    raise exception 'No pending snatch';
  end if;
  v_cap := setting_int(v_team.event_id, 'snatch_total', 100);
  v_max := setting_int(v_team.event_id, 'snatch_max_per_team', 50);

  for v_tid, v_amt in
    select (e ->> 'team_id')::uuid, sum((e ->> 'amount')::int)::int
    from jsonb_array_elements(coalesce(p_alloc, '[]'::jsonb)) e
    group by 1
  loop
    if v_amt is null or v_amt <= 0 then continue; end if;
    if v_tid = v_team.id then raise exception 'You cannot snatch from your own team'; end if;
    if not exists (select 1 from teams where id = v_tid and event_id = v_team.event_id) then
      raise exception 'Unknown team';
    end if;
    if v_amt > v_max then
      raise exception 'You can snatch at most % points from a single team', v_max;
    end if;
    v_total := v_total + v_amt;
  end loop;
  if v_total > v_cap then
    raise exception 'You can snatch at most % points in total', v_cap;
  end if;

  for v_tid, v_amt in
    select (e ->> 'team_id')::uuid, sum((e ->> 'amount')::int)::int
    from jsonb_array_elements(coalesce(p_alloc, '[]'::jsonb)) e
    group by 1
  loop
    if v_amt is null or v_amt <= 0 then continue; end if;
    v_target_pts := team_points(v_tid);
    v_actual := least(v_amt, greatest(v_target_pts, 0));
    if v_actual <= 0 then continue; end if;
    perform add_points(v_tid, -v_actual, 'snatch_loss', 'Points snatched by ' || v_team.name);
    perform add_points(v_team.id, v_actual, 'snatch_gain',
      'Snatched from ' || (select name from teams where id = v_tid));
    perform push_notification(v_team.event_id, 'team', v_tid, null, 'warning', 'snatched',
      'Points snatched',
      v_team.name || ' snatched ' || v_actual || ' points from your team.');
    v_gained := v_gained + v_actual;
  end loop;

  update snatches set status = 'done', allocations = coalesce(p_alloc, '[]'::jsonb) where id = v_sn.id;
  perform push_notification(v_team.event_id, 'team', v_team.id, null, 'happy', 'snatch_done',
    'Snatch complete', 'Your team seized ' || v_gained || ' points from rival teams.');
  return v_gained;
end $$;

create or replace function player_reveal_standing(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_team teams; v_ev events; v_cl clusters;
begin
  v_team := lock_team(p_token);
  select * into v_ev from events where id = v_team.event_id;
  select * into v_cl from clusters where event_id = v_ev.id and is_active;
  if not found or v_cl.position <> coalesce((v_ev.settings ->> 'standing_cluster_position')::int, 1) then
    raise exception 'Standings can only be revealed during Cluster %',
      coalesce((v_ev.settings ->> 'standing_cluster_position')::int, 1);
  end if;
  if v_team.standing_used >= coalesce((v_ev.settings ->> 'standing_max_uses')::int, 2) then
    raise exception 'Your team has used all its standing reveals';
  end if;
  update teams set standing_used = standing_used + 1 where id = v_team.id;
  -- a team only ever learns its own place, never anyone else's name or score
  return (
    select jsonb_build_object('rank', q.rn, 'total', q.total, 'points', q.points)
    from (
      select s.team_id, s.points,
             rank() over (order by s.points desc) as rn,
             count(*) over () as total
      from team_standings s
      where s.event_id = v_team.event_id
    ) q
    where q.team_id = v_team.id);
end $$;

create or replace function player_use_freeze(p_token uuid, p_target uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_team teams; v_target teams; v_tp team_powers; v_f power_freezes; v_serving boolean; v_mins int;
begin
  v_team := lock_team(p_token);
  if p_target = v_team.id then
    raise exception 'You cannot freeze your own team';
  end if;
  perform tick_freezes();
  select * into v_target from teams where id = p_target and event_id = v_team.event_id for update;
  if not found then
    raise exception 'Team not found';
  end if;
  if v_target.frozen then
    raise exception '% is already frozen', v_target.name;
  end if;
  if exists (select 1 from power_freezes where target_team_id = p_target and status in ('pending', 'active')) then
    raise exception '% is already about to be frozen', v_target.name;
  end if;

  select tp.* into v_tp
  from team_powers tp join powers p on p.id = tp.power_id
  where tp.team_id = v_team.id and p.key = 'freeze' and tp.uses_left > 0
  order by tp.created_at limit 1
  for update of tp;
  if not found then
    raise exception 'Your team has no Freeze left';
  end if;
  update team_powers set uses_left = uses_left - 1 where id = v_tp.id;

  insert into power_freezes (event_id, by_team_id, target_team_id)
  values (v_team.event_id, v_team.id, p_target) returning * into v_f;

  v_serving := exists (select 1 from team_location_state where team_id = p_target and status = 'serving');
  if v_serving then
    v_mins := greatest(round(setting_int(v_team.event_id, 'freeze_duration_s', 600) / 60.0), 1);
    perform push_notification(v_team.event_id, 'team', v_team.id, null, 'info', 'freeze_armed',
      'Freeze armed',
      v_target.name || ' is in a challenge. The ' || v_mins || ' minute freeze begins the moment they finish. '
      || 'You can already track them on the Marauder''s Map.');
    perform push_notification(v_team.event_id, 'admin', v_target.id, null, 'warning', 'freeze',
      v_team.name || ' will freeze ' || v_target.name,
      v_target.name || ' is in a challenge. The freeze starts when it ends.');
    return jsonb_build_object('status', 'pending');
  end if;

  perform activate_freeze(v_f.id);
  return jsonb_build_object('status', 'active');
end $$;

create or replace function player_use_skip_queue(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_team teams; v_st team_location_state; v_tp team_powers;
  v_ahead int; v_p double precision; v_n double precision; v_new double precision;
begin
  v_team := lock_team(p_token);

  select * into v_st from team_location_state
  where team_id = v_team.id and status = 'reached' for update;
  if not found then
    raise exception 'You can only skip the queue while waiting in one';
  end if;
  if v_st.priority then
    raise exception 'Your team has already skipped this queue';
  end if;

  select count(*) into v_ahead
  from team_location_state o join teams ot on ot.id = o.team_id
  where o.location_id = v_st.location_id and o.status = 'reached' and o.team_id <> v_team.id
    and not ot.frozen and o.queue_pos < v_st.queue_pos;
  if v_ahead = 0 then
    raise exception 'You are already first in the queue';
  end if;

  select tp.* into v_tp
  from team_powers tp join powers p on p.id = tp.power_id
  where tp.team_id = v_team.id and p.key = 'skip_queue' and tp.uses_left > 0
  order by tp.created_at limit 1
  for update of tp;
  if not found then
    raise exception 'Your team has no Skip the Queue left';
  end if;
  update team_powers set uses_left = uses_left - 1 where id = v_tp.id;

  -- after any teams that already skipped, before everyone else
  select max(queue_pos) into v_p from team_location_state
  where location_id = v_st.location_id and status = 'reached' and priority and team_id <> v_team.id;
  select min(queue_pos) into v_n from team_location_state
  where location_id = v_st.location_id and status = 'reached' and not priority and team_id <> v_team.id;
  v_new := case
    when v_p is not null and v_n is not null then (v_p + v_n) / 2
    when v_p is not null then v_p + 1
    when v_n is not null then v_n - 1
    else v_st.queue_pos end;

  update team_location_state set queue_pos = v_new, priority = true, updated_at = now() where id = v_st.id;

  perform push_notification(v_team.event_id, 'team', v_team.id, null, 'happy', 'priority_set',
    'You skipped the queue', 'You are next in line, served right after the team currently being served.');
  perform push_notification(v_team.event_id, 'location', null, v_st.location_id, 'warning', 'priority',
    v_team.name || ' skipped the queue',
    'Serve them right after your current team. They are now first in your queue.',
    jsonb_build_object('team_id', v_team.id));
  perform push_notification(v_team.event_id, 'admin', v_team.id, v_st.location_id, 'info', 'priority',
    v_team.name || ' skipped the queue', v_team.name || ' used Skip the Queue and is now first in line.');

  return jsonb_build_object('passed', v_ahead);
end $$;
