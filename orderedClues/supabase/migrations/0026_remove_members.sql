-- Removing players from a team.
--
--  * admin_remove_member takes one player off a team. Their phone is logged out (their session
--    stops working, so the app asks them to sign in again) and their number is free to join again,
--    in this team or another. Their teammates are told.
--  * Resetting an event now also removes every player from their team, so the roster is empty and
--    everyone logs in afresh. Teams, passwords, clues and settings are still kept.

create or replace function admin_remove_member(p_member uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m members; v_team text;
begin
  perform assert_admin();
  delete from members where id = p_member returning * into m;
  if not found then
    raise exception 'That player is no longer in a team';
  end if;
  select name into v_team from teams where id = m.team_id;
  perform push_notification(m.event_id, 'team', m.team_id, null, 'info', 'member_removed',
    m.name || ' was removed from the team', 'The control room removed ' || m.name || ' from ' || v_team || '.');
end $$;

revoke execute on function admin_remove_member(uuid) from public, anon;
grant execute on function admin_remove_member(uuid) to authenticated;

-- reset also empties the roster
create or replace function admin_reset_event(p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  delete from death_eater_sabotages where event_id = p_event;
  delete from power_sales         where event_id = p_event;
  delete from power_auctions      where event_id = p_event;
  delete from power_freezes       where event_id = p_event;
  delete from position_reports    where event_id = p_event;
  delete from member_positions    where event_id = p_event;
  delete from reach_checks        where event_id = p_event;
  delete from snatches            where event_id = p_event;
  delete from notifications       where event_id = p_event;
  delete from team_hints          where event_id = p_event;
  delete from team_location_state where event_id = p_event;
  delete from team_powers         where event_id = p_event;
  delete from ledger              where event_id = p_event;
  update teams     set frozen = false, freeze_until = null, standing_used = 0, freeze_penalized_at = null where event_id = p_event;
  update teams set active = true, inactive_reason = '', active_since = now(), together_state = 'unknown',
                   together_detail = null, together_request_id = null, together_request_at = null,
                   together_checked_at = null, together_alerted_at = null
   where event_id = p_event;
  -- every player is removed from their team: the roster starts empty and everyone logs in again
  delete from members where event_id = p_event;
  update locations set overloaded = false                where event_id = p_event;
  update clusters  set is_active = false                 where event_id = p_event;
  update volunteers set location_id = null
   where location_id in (select id from locations where event_id = p_event);
end $$;

grant execute on function admin_reset_event(uuid) to authenticated;
