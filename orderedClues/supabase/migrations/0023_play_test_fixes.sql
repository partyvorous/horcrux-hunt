-- Fixes and rules from play-testing:
--  * a volunteer can serve only a team that has reached, and only the team at the front of the queue
--    (A is served, then B can be served, then C)
--  * hints open in order: Hint 2 only after Hint 1 is revealed, Hint 3 after Hint 2, and so on
--  * the control room is notified when a frozen team moves (once per cooldown, with or without a
--    penalty)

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
         reached_at = coalesce(reached_at, now()), help_requested = false, updated_at = now()
   where id = v_st.id;
  perform push_notification(v_loc.event_id, 'team', p_team, null, 'info', 'serving',
    'The volunteer is ready for you',
    'Your team is being served. Reveal your challenge to begin.');
end $$;

create or replace function player_reveal_hint(p_token uuid, p_hint uuid, p_use_power boolean default false)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_m members; v_team teams; v_ev events; v_h hints; v_loc locations; v_tp team_powers;
  v_cost int; v_access text; v_rn int;
begin
  v_team := lock_team(p_token);
  perform assert_not_frozen(v_team);
  v_m := member_ctx(p_token);

  select * into v_h from hints where id = p_hint;
  if not found then raise exception 'Hint not found'; end if;
  select * into v_loc from locations where id = v_h.location_id;
  if v_loc.event_id <> v_team.event_id then raise exception 'Hint not found'; end if;
  v_access := location_access(v_team.id, v_loc.id);
  if v_access = 'locked' then raise exception 'This clue is still sealed'; end if;
  if v_access = 'done' then raise exception 'This chapter is already closed'; end if;

  if exists (select 1 from team_hints where team_id = v_team.id and hint_id = p_hint) then
    return jsonb_build_object('already', true);
  end if;

  -- hints open in order: Hint 2 only once Hint 1 is revealed, Hint 3 after Hint 2, and so on
  if exists (
    select 1 from hints p
    where p.location_id = v_h.location_id and p.number < v_h.number
      and (case when p.kind = 'text' then p.body else p.url end) <> ''
      and not exists (select 1 from team_hints th where th.hint_id = p.id and th.team_id = v_team.id)
  ) then
    raise exception 'Reveal the earlier hint first';
  end if;

  select * into v_ev from events where id = v_team.event_id;
  v_cost := coalesce((v_ev.settings -> 'hint_costs' ->> (least(greatest(v_h.number, 1), 4) - 1))::int, 0);
  select count(*) into v_rn from locations z
   where z.cluster_id = v_loc.cluster_id and z.position <= v_loc.position;

  if p_use_power then
    if v_h.number > 2 then
      raise exception 'The Free Hints power only works on Hint 1 or Hint 2';
    end if;
    select tp.* into v_tp
    from team_powers tp join powers p on p.id = tp.power_id
    where tp.team_id = v_team.id and p.key = 'free_hint' and tp.uses_left > 0
    order by tp.created_at limit 1
    for update of tp;
    if not found then
      raise exception 'Your team has no free hints left';
    end if;
    update team_powers set uses_left = uses_left - 1 where id = v_tp.id;
    v_cost := 0;
  else
    perform add_points(v_team.id, -v_cost, 'hint',
      'Hint ' || v_h.number || ' on Clue ' || v_rn, v_m.name);
  end if;

  insert into team_hints (event_id, team_id, hint_id, used_power, points_spent, revealed_by)
  values (v_team.event_id, v_team.id, v_h.id, p_use_power, v_cost, v_m.id);

  return jsonb_build_object('already', false, 'cost', v_cost, 'used_power', p_use_power);
end $$;

create or replace function player_report_freeze_position(
  p_token uuid, p_lat double precision, p_lng double precision, p_accuracy double precision
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_m members; v_team teams; v_moved double precision; v_pen int; v_cool int; v_due boolean;
begin
  v_m := member_ctx(p_token);
  select * into v_team from teams where id = v_m.team_id for update;
  if not v_team.frozen then
    return jsonb_build_object('frozen', false);
  end if;
  if v_m.freeze_lat is null then
    update members set freeze_lat = p_lat, freeze_lng = p_lng where id = v_m.id;
    return jsonb_build_object('frozen', true, 'anchored', true);
  end if;

  v_moved := greatest(geo_distance_m(v_m.freeze_lat, v_m.freeze_lng, p_lat, p_lng)
                      - least(coalesce(p_accuracy, 0), 50), 0);
  if v_moved <= setting_int(v_team.event_id, 'freeze_radius_m', 40) then
    return jsonb_build_object('frozen', true, 'moved', false);
  end if;

  v_pen := setting_int(v_team.event_id, 'freeze_penalty', 20);
  v_cool := setting_int(v_team.event_id, 'freeze_cooldown_s', 120);
  -- one report per cooldown, whether or not a penalty is set
  v_due := v_team.freeze_penalized_at is null
           or v_team.freeze_penalized_at < now() - make_interval(secs => v_cool);
  if v_due then
    if v_pen > 0 then
      perform add_points(v_team.id, -v_pen, 'freeze', 'Moved while frozen');
      perform push_notification(v_team.event_id, 'team', v_team.id, null, 'warning', 'freeze_penalty',
        'You moved while frozen', v_pen || ' points deducted. Stay where you are until the freeze lifts.');
    end if;
    -- the control room hears about it too
    perform push_notification(v_team.event_id, 'admin', v_team.id, null, 'warning', 'freeze_moved',
      'A frozen team is moving',
      v_team.name || ' moved about ' || round(v_moved) || ' m while frozen' ||
      case when v_pen > 0 then ' (' || v_pen || ' points deducted).' else '.' end);
    update teams set freeze_penalized_at = now() where id = v_team.id;
  end if;
  update members set freeze_lat = p_lat, freeze_lng = p_lng where id = v_m.id; -- new baseline
  return jsonb_build_object('frozen', true, 'moved', true);
end $$;
