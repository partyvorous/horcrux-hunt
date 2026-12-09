-- A "please log back in" pop-up that the control room can push to a team.
--
-- The automatic "we cannot track X" card is gone from the player screen. Instead the control room
-- presses a button (per team, or for every team with an unreachable member) and the team's screens
-- show a pop-up asking them to log back in to the application, else the team might get blocked.

alter table teams
  add column nudge_id uuid,
  add column nudge_at timestamptz;

-- Teams with a silent member are those the "remind everyone" button reaches; a single team is
-- always reminded when named.
create or replace function admin_push_login_reminder(p_event uuid, p_team uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_after int;
begin
  perform assert_admin();
  v_after := setting_int(p_event, 'offline_after_s', 180);
  update teams t
     set nudge_id = gen_random_uuid(), nudge_at = now()
   where t.event_id = p_event
     and t.active
     and (
       (p_team is not null and t.id = p_team)
       or (p_team is null and exists (
             select 1 from members m
             where m.team_id = t.id and m.excuse is null and member_silent_s(m, t) > v_after))
     );
end $$;

revoke execute on function admin_push_login_reminder(uuid, uuid) from public, anon;
grant execute on function admin_push_login_reminder(uuid, uuid) to authenticated;

-- the team's tracking snapshot now carries the latest reminder
create or replace function tracking_snapshot(p_team uuid, p_member uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t teams; ev events; v_after int; v_block int;
begin
  select * into t from teams where id = p_team;
  select * into ev from events where id = t.event_id;
  if not tracking_on(ev.id) then
    return jsonb_build_object('enabled', false);
  end if;
  v_after := setting_int(ev.id, 'offline_after_s', 180);
  v_block := setting_int(ev.id, 'offline_block_s', 900);
  return jsonb_build_object(
    'enabled', true,
    'request_id', t.together_request_id,
    'checking', t.together_request_at is not null
                and coalesce(t.together_checked_at, 'epoch') < t.together_request_at
                and now() < t.together_request_at + interval '45 seconds',
    'nudge', case when t.nudge_id is not null
                  then jsonb_build_object('id', t.nudge_id, 'at', t.nudge_at) end,
    'state', t.together_state,
    'detail', t.together_detail,
    'checked_at', t.together_checked_at,
    'problems', case when not t.active or not ev.is_active then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', m.id, 'name', m.name, 'silent_s', round(member_silent_s(m, t)),
          'block_in_s', case when v_block > 0 then greatest(round(v_block - member_silent_s(m, t)), 0) end)
        order by m.name)
      from members m
      where m.team_id = t.id and m.excuse is null and member_silent_s(m, t) > v_after), '[]'::jsonb) end,
    'excused', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'reason', m.excuse) order by m.name)
      from members m where m.team_id = t.id and m.excuse is not null), '[]'::jsonb)
  );
end $$;
