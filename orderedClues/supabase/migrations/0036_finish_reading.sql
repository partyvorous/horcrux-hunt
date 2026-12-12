-- "Mark as read": a team can end the reading time of a timed mission early.
--
--   * player_finish_reading(p_token) ends the reading phase of the team's timed mission at once. It sets
--     reading_ends_at to now and moves mission_ends_at so the mission still gets exactly the time it was
--     given when the clock started: new mission_ends_at = now + (old mission_ends_at - old
--     reading_ends_at). A later edit of the location's timing never changes it, as with player_start_mission.
--   * Idempotent: if the reading time has already ended (naturally or by an earlier call, from this phone
--     or a teammate's) nothing changes and the current deadlines are returned. A double tap never gives
--     a second head start.
--   * Only while the team is being served on a timed mission that it has revealed. For an untimed
--     mission nothing is recorded and {"timed": false} is returned; before the team has revealed a timed
--     mission it says so. Staged missions behave the same (the clock belongs to the whole mission).
--   * The update of the state row pings the team's and the volunteers' live channels, so a teammate's
--     phone and the volunteer's "Serving now" card (Reading -> Mission) refresh by themselves.
--
-- player_state and volunteer_state already carry both deadlines, so neither is redefined.

create or replace function player_finish_reading(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_team teams; v_st team_location_state; v_sec location_secrets; v_len interval;
begin
  v_team := lock_team(p_token);
  perform assert_not_frozen(v_team);

  select * into v_st from team_location_state
   where team_id = v_team.id and status = 'serving' for update;
  if not found then
    raise exception 'Your team is not being served right now';
  end if;

  select * into v_sec from location_secrets where location_id = v_st.location_id;
  if v_st.mission_started_at is null or v_st.reading_ends_at is null or v_st.mission_ends_at is null then
    if coalesce(v_sec.timed, false) then
      raise exception 'Reveal the challenge first';
    end if;
    -- untimed mission: there is no reading time to end
    return jsonb_build_object('timed', false, 'server_now', now());
  end if;

  -- still reading: end it now and keep the mission's own length
  if now() < v_st.reading_ends_at then
    v_len := v_st.mission_ends_at - v_st.reading_ends_at;
    update team_location_state
       set reading_ends_at = now(),
           mission_ends_at = now() + v_len,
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

grant execute on function player_finish_reading(uuid) to anon, authenticated;
