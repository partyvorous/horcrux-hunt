-- Teams are never put on hold automatically.
--
-- Earlier a member silent for offline_block_s seconds got their whole team put on hold. That is
-- removed: an unreachable member is only shown on the Roster, and a team goes on hold only when the
-- control room puts it there. The offline_block_s setting is no longer read.

-- the lazy heartbeat of the tracking system, without the automatic hold
create or replace function tick_tracking(p_team uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  t teams; ev events; v_every int;
begin
  select * into t from teams where id = p_team;
  if not found or not t.active then return; end if;
  select * into ev from events where id = t.event_id;
  if not ev.is_active or not tracking_on(ev.id) then return; end if;

  v_every := setting_int(ev.id, 'together_interval_s', 600);
  if t.together_request_at is not null and coalesce(t.together_checked_at, 'epoch') < t.together_request_at then
    if now() >= t.together_request_at + interval '20 seconds' then
      perform evaluate_together(t.id);
    end if;
  elsif v_every > 0
        and now() >= greatest(coalesce(t.together_request_at, 'epoch'), t.active_since) + make_interval(secs => v_every)
        and (select count(*) from members where team_id = t.id and excuse is null) >= 2 then
    update teams
       set together_request_id = gen_random_uuid(), together_request_at = now()
     where id = t.id
       and now() >= greatest(coalesce(together_request_at, 'epoch'), active_since) + make_interval(secs => v_every);
  end if;
end $$;

-- what a team's screen knows about tracking, without the countdown to a hold
create or replace function tracking_snapshot(p_team uuid, p_member uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t teams; ev events; v_after int;
begin
  select * into t from teams where id = p_team;
  select * into ev from events where id = t.event_id;
  if not tracking_on(ev.id) then
    return jsonb_build_object('enabled', false);
  end if;
  v_after := setting_int(ev.id, 'offline_after_s', 180);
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
          'id', m.id, 'name', m.name, 'silent_s', round(member_silent_s(m, t)))
        order by m.name)
      from members m
      where m.team_id = t.id and m.excuse is null and member_silent_s(m, t) > v_after), '[]'::jsonb) end,
    'excused', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'reason', m.excuse) order by m.name)
      from members m where m.team_id = t.id and m.excuse is not null), '[]'::jsonb)
  );
end $$;
