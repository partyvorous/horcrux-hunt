-- Deleting a team from the control room.
--
--   * admin_delete_team removes a team and everything that belongs to it, in one step on the server.
--     Every table that points at a team does so with ON DELETE CASCADE (checked against the
--     migrations: members, team_powers, ledger, team_location_state, team_hints, notifications,
--     snatches, power_sales, power_freezes (as freezer and as target), reach_checks,
--     position_reports, member_positions, death_eaters, death_eater_sabotages), so the delete of the
--     team row is enough and nothing is left behind. Location-wide rows (location_secrets, hints,
--     stages, notifications for a volunteer, announcements) do not belong to a team and stay.
--   * Players of the team: their sessions point at member rows that no longer exist, so the next call
--     fails with "Session expired. Please log in again.", which the player app answers by returning to
--     the sign-in screen. Nothing crashes. The deleted team no longer appears in the team list.
--   * A team that was on its way, queued or being served: its state row disappears with it, so it
--     drops out of the volunteer's lists and out of every queue. Queue places are compared by value
--     (queue_pos), never counted, so the teams behind it keep their order and simply move up. The
--     volunteer at that location is told the team was removed. Row deletes ping the volunteers' and
--     the control room's live channel, so their screens refresh by themselves.
--   * A freeze the team had cast on a rival is not undone: the rival's own timer (freeze_until) lifts
--     it as usual. A freeze waiting for the deleted team to finish a challenge is simply dropped.
--
-- Run after 0032. Safe to run once.

create or replace function admin_delete_team(p_team uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_team teams; v_st team_location_state; v_members int;
begin
  perform assert_admin();

  select * into v_team from teams where id = p_team for update;
  if not found then
    raise exception 'That team no longer exists';
  end if;
  select count(*) into v_members from members where team_id = p_team;

  -- the volunteer where the team was heading, waiting or being served is told (one such row at most)
  select * into v_st from team_location_state
   where team_id = p_team and status in ('heading', 'reached', 'serving');
  if found then
    perform push_notification(v_team.event_id, 'location', null, v_st.location_id, 'info', 'left',
      v_team.name || ' was removed',
      'The control room removed ' || v_team.name || ' from the hunt. It is no longer in your list.');
  end if;

  -- everything that belongs to the team goes with it (all foreign keys cascade)
  delete from teams where id = p_team;

  perform push_notification(v_team.event_id, 'admin', null, null, 'info', 'team_deleted',
    v_team.name || ' was deleted',
    'The team, its ' || v_members || case when v_members = 1 then ' player' else ' players' end
      || ', points and progress were removed.');
end $$;

revoke execute on function admin_delete_team(uuid) from public, anon;
grant execute on function admin_delete_team(uuid) to authenticated;
