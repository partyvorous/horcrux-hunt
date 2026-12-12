-- A volunteer can take points away when completing a stage.
--
--   * volunteer_complete (was 0031) now accepts a negative number of points, down to -1000, as well
--     as 0 up to 10000 (the upper limit is unchanged; max_points on the location is only the suggested
--     value shown to the volunteer). The attempt is completed exactly as before whatever the sign, so
--     it counts as finished and opens the clues that wait for it.
--   * A positive award is a ledger row of kind 'award', as before. A negative one is a row of kind
--     'deduction' with the (negative) delta, so the Points tab shows it as a deduction. 0 writes no
--     ledger row, as before.
--   * The team's notification reads "20 points have been deducted from <team>" for a negative number
--     (and is a warning), instead of "-20 points have been awarded".
--   * team_location_state.points_awarded keeps the signed value. Scores are not clamped anywhere, so a
--     team can go below zero, as it can today through hints, skips and admin deductions.

create or replace function volunteer_complete(p_token uuid, p_team uuid, p_points int, p_sabotage boolean default null)
returns void
language plpgsql security definer set search_path = public as $$
declare v volunteers; v_loc locations; v_st team_location_state; v_rn int; v_name text; v_tasks int; v_de text;
  v_sec location_secrets; v_total int;
begin
  v := volunteer_ctx(p_token);
  v_loc := volunteer_live_location(v);
  if p_points is null or p_points < -1000 or p_points > 10000 then
    raise exception 'Enter points between -1000 and 10000';
  end if;
  select * into v_st from team_location_state
  where team_id = p_team and location_id = v_loc.id and status = 'serving' for update;
  if not found then
    raise exception 'That team is not being served';
  end if;
  -- a staged mission is completed from its last stage only
  select * into v_sec from location_secrets where location_id = v_loc.id;
  if coalesce(v_sec.staged, false) then
    select count(*) into v_total from mission_stages where location_id = v_loc.id;
    if v_total > 0 and least(v_st.stage_index, v_total - 1) < v_total - 1 then
      raise exception 'This mission has stages: the team is on stage % of %. Move it to the last stage before completing',
        least(v_st.stage_index, v_total - 1) + 1, v_total;
    end if;
  end if;
  -- where the Death Eaters have a task, the volunteer must say whether this team was sabotaged
  select count(*) into v_tasks from death_eater_tasks where location_id = v_loc.id;
  if v_tasks > 0 and p_sabotage is null then
    raise exception 'Say whether the Death Eater sabotaged this team';
  end if;
  select count(*) into v_rn from locations z
   where z.cluster_id = v_loc.cluster_id and z.position <= v_loc.position;
  select name into v_name from teams where id = p_team;

  update team_location_state
     set status = 'completed', completed_at = now(), points_awarded = p_points,
         queue_pos = null, updated_at = now()
   where id = v_st.id;
  if p_points > 0 then
    perform add_points(p_team, p_points, 'award', 'Completed Clue ' || v_rn, v.name);
  elsif p_points < 0 then
    perform add_points(p_team, p_points, 'deduction', 'Completed Clue ' || v_rn || ', points deducted', v.name);
  end if;
  if v_tasks > 0 and p_sabotage then
    insert into death_eater_sabotages (event_id, team_id, task_id, location_id, marked_by)
    select v_loc.event_id, p_team, d.id, v_loc.id, v.name
    from death_eater_tasks d where d.location_id = v_loc.id
    on conflict (team_id, task_id) do nothing;
    select name into v_de from death_eaters where team_id = p_team;
    perform push_notification(v_loc.event_id, 'admin', p_team, v_loc.id, 'warning', 'sabotage',
      'Death Eater sabotage',
      coalesce(v_de, 'The Death Eater of ' || v_name) || ' sabotaged ' || v_name || ' at ' || v_loc.name || '.');
  end if;
  if p_points < 0 then
    perform push_notification(v_loc.event_id, 'team', p_team, null, 'warning', 'completed',
      'Stage completed',
      'Stage completed. ' || (-p_points) || ' points have been deducted from ' || v_name || '.');
  elsif p_points = 0 then
    perform push_notification(v_loc.event_id, 'team', p_team, null, 'info', 'completed',
      'Stage completed',
      'Stage completed. No points were awarded to ' || v_name || '.');
  else
    perform push_notification(v_loc.event_id, 'team', p_team, null, 'happy', 'completed',
      'Stage completed',
      'Well played. ' || p_points || ' points have been awarded to ' || v_name || '.');
  end if;
  perform activate_pending_freeze(p_team);
end $$;

grant execute on function volunteer_complete(uuid, uuid, int, boolean) to anon, authenticated;
