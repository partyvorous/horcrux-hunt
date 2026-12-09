-- Tracking, togetherness, team status and announcements.
--
--  * The control room can switch tracking off (events.settings.tracking_enabled = 0). With it off no
--    phone reports positions or pings, and none of the checks below run.
--  * With tracking on, every open player app pings once a minute (player_ping), carrying its position
--    when location is allowed. That makes three things possible:
--      - "not able to track X": a member who has not pinged for offline_after_s is flagged to the whole
--        team, and after offline_block_s the team is put on hold. A teammate can excuse the member
--        (battery died and so on), after which that member is no longer tracked.
--      - togetherness checks: every together_interval_s the system asks every phone for a fresh fix,
--        and 20 s later works out who stands within together_radius_m of whom. Different places raise
--        a notification for the control room. The control room can also run a check on demand.
--  * A team can be put on hold with a reason by the control room; its players are then blocked.
--  * Announcements reach every team and every volunteer.

alter table teams
  add column active              boolean     not null default true,
  add column inactive_reason     text        not null default '',
  add column active_since        timestamptz not null default now(),
  add column together_state      text        not null default 'unknown' check (together_state in ('unknown', 'together', 'apart')),
  add column together_detail     jsonb,
  add column together_request_id uuid,
  add column together_request_at timestamptz,
  add column together_checked_at timestamptz,
  add column together_alerted_at timestamptz;

alter table members
  add column last_ping_at  timestamptz,
  add column last_fix_at   timestamptz,
  add column last_lat      double precision,
  add column last_lng      double precision,
  add column last_accuracy double precision,
  add column excuse        text,
  add column excuse_at     timestamptz;

create table announcements (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references events (id) on delete cascade,
  title      text not null check (length(trim(title)) > 0),
  body       text not null default '',
  created_at timestamptz not null default now()
);
create index announcements_event on announcements (event_id, created_at desc);
alter table announcements enable row level security;
create policy admin_all on announcements for all to authenticated using (true) with check (true);
grant select, insert, update, delete on announcements to authenticated;
create trigger bc_announcements after insert or update or delete on announcements
  for each row execute function broadcast_change('ops');

-- ---------------------------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------------------------
create or replace function tracking_on(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select setting_int(p_event, 'tracking_enabled', 1) = 1
$$;

-- When a member was last heard from: their last ping, or when they joined, or when the team was
-- last put on duty, whichever is latest. Seconds since then.
create or replace function member_silent_s(p_member members, p_team teams) returns double precision
language sql stable as $$
  select extract(epoch from now() - greatest(coalesce(p_member.last_ping_at, p_member.created_at), p_team.active_since))
$$;

-- Works out who is with whom from the fixes sent since the check was requested.
create or replace function evaluate_together(p_team uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  t teams; v_radius int; r record;
  ids uuid[] := '{}'; names text[] := '{}'; lats double precision[] := '{}'; lngs double precision[] := '{}';
  comp int[] := '{}'; silent text[] := '{}'; excused text[] := '{}';
  n int; i int; j int; k int; ci int; cj int;
  groups jsonb := '[]'::jsonb; g text[]; v_state text; v_prev text; v_text text;
begin
  -- two pings can land together; only the first one evaluates a given check
  select * into t from teams where id = p_team for update;
  if not found or t.together_request_at is null
     or coalesce(t.together_checked_at, 'epoch') >= t.together_request_at then
    return;
  end if;
  v_radius := setting_int(t.event_id, 'together_radius_m', 100);

  for r in select * from members where team_id = p_team order by name loop
    if r.excuse is not null then
      excused := excused || r.name;
    elsif t.together_request_at is not null and r.last_fix_at is not null and r.last_fix_at >= t.together_request_at then
      ids := ids || r.id; names := names || r.name; lats := lats || r.last_lat; lngs := lngs || r.last_lng;
    else
      silent := silent || r.name;
    end if;
  end loop;

  n := coalesce(cardinality(ids), 0);
  for i in 1 .. n loop comp[i] := i; end loop;
  for i in 1 .. n loop
    for j in i + 1 .. n loop
      if geo_distance_m(lats[i], lngs[i], lats[j], lngs[j]) <= v_radius and comp[i] <> comp[j] then
        ci := comp[i]; cj := comp[j];
        for k in 1 .. n loop if comp[k] = cj then comp[k] := ci; end if; end loop;
      end if;
    end loop;
  end loop;

  for ci in select distinct c from unnest(comp) as u(c) order by c loop
    g := '{}';
    for i in 1 .. n loop if comp[i] = ci then g := g || names[i]; end if; end loop;
    groups := groups || jsonb_build_array(to_jsonb(g));
  end loop;

  v_state := case when n < 2 then 'unknown' when jsonb_array_length(groups) = 1 then 'together' else 'apart' end;
  v_prev := t.together_state;

  update teams
     set together_state = v_state,
         together_detail = jsonb_build_object('groups', groups, 'silent', to_jsonb(silent),
                                              'excused', to_jsonb(excused), 'radius_m', v_radius),
         together_checked_at = now()
   where id = p_team;

  if v_state = 'apart'
     and (v_prev <> 'apart' or t.together_alerted_at is null or t.together_alerted_at < now() - interval '10 minutes') then
    select string_agg(array_to_string(ARRAY(select jsonb_array_elements_text(e)), ', '), '  |  ') into v_text
      from jsonb_array_elements(groups) as e;
    perform push_notification(t.event_id, 'admin', t.id, null, 'warning', 'apart',
      'Team not together', t.name || ' is split: ' || v_text || '.');
    update teams set together_alerted_at = now() where id = p_team;
  end if;
end $$;

-- The lazy heartbeat of the tracking system, run whenever a phone pings or the control room looks:
-- puts a team on hold when a member has been silent too long, finishes a togetherness check whose
-- 20 s window has passed, and starts the next scheduled one.
create or replace function tick_tracking(p_team uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  t teams; ev events; v_block int; v_every int; v_name text; v_off double precision;
begin
  select * into t from teams where id = p_team;
  if not found or not t.active then return; end if;
  select * into ev from events where id = t.event_id;
  if not ev.is_active or not tracking_on(ev.id) then return; end if;

  v_block := setting_int(ev.id, 'offline_block_s', 900);
  if v_block > 0 then
    select m.name, member_silent_s(m, t) into v_name, v_off
    from members m where m.team_id = t.id and m.excuse is null
    order by member_silent_s(m, t) desc limit 1;
    if v_off is not null and v_off >= v_block then
      update teams
         set active = false,
             inactive_reason = v_name || ' could not be reached for ' || round(v_off / 60) || ' minutes. Ask them to open the app, then tell the control room.'
       where id = t.id and active;
      if found then
        perform push_notification(ev.id, 'admin', t.id, null, 'warning', 'auto_hold',
          'Team put on hold', t.name || ': ' || v_name || ' has been silent for ' || round(v_off / 60) || ' minutes.');
        perform push_notification(ev.id, 'team', t.id, null, 'warning', 'on_hold',
          'Your team is on hold', v_name || ' could not be reached. Get them back online, then ask the control room to reopen your hunt.');
        return;
      end if;
    end if;
  end if;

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

-- What a team's screen needs to know about tracking.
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

-- ---------------------------------------------------------------------------------------------
-- Player RPCs
-- ---------------------------------------------------------------------------------------------
-- Sent about once a minute while the app is open, and again whenever a togetherness check starts.
create or replace function player_ping(
  p_token uuid, p_lat double precision default null, p_lng double precision default null,
  p_accuracy double precision default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_m members; t teams; v_fix boolean;
begin
  v_m := member_ctx(p_token);
  if not tracking_on(v_m.event_id) then
    return jsonb_build_object('tracking', false);
  end if;
  v_fix := p_lat is not null and p_lng is not null and abs(p_lat) <= 90 and abs(p_lng) <= 180;
  update members
     set last_ping_at = now(),
         last_fix_at = case when v_fix then now() else last_fix_at end,
         last_lat = case when v_fix then p_lat else last_lat end,
         last_lng = case when v_fix then p_lng else last_lng end,
         last_accuracy = case when v_fix then p_accuracy else last_accuracy end
   where id = v_m.id;
  perform tick_tracking(v_m.team_id);
  select * into t from teams where id = v_m.team_id;
  return jsonb_build_object('tracking', true, 'request_id', t.together_request_id, 'active', t.active);
end $$;

-- Any team member can say that a teammate has a problem; that teammate is then no longer tracked.
create or replace function player_set_excuse(p_token uuid, p_member uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_m members; v_target members;
begin
  v_m := member_ctx(p_token);
  select * into v_target from members where id = p_member and team_id = v_m.team_id;
  if not found then
    raise exception 'That person is not in your team';
  end if;
  if p_reason is null or p_reason not in (
       'Phone battery died', 'Internet exhausted for the day', 'Phone lost or broken',
       'Medical or emergency', 'Other') then
    raise exception 'Choose one of the reasons';
  end if;
  update members set excuse = p_reason, excuse_at = now() where id = p_member;
  perform push_notification(v_m.event_id, 'admin', v_m.team_id, null, 'info', 'excuse',
    v_target.name || ' is no longer tracked',
    (select name from teams where id = v_m.team_id) || ': ' || p_reason || ' (reported by ' || v_m.name || ').');
  update teams set together_state = together_state where id = v_m.team_id; -- wakes the team's screens
end $$;

-- ---------------------------------------------------------------------------------------------
-- Admin RPCs
-- ---------------------------------------------------------------------------------------------
create or replace function admin_set_tracking(p_event uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  update events
     set settings = settings || jsonb_build_object('tracking_enabled', case when p_on then 1 else 0 end)
   where id = p_event;
  if not found then raise exception 'Event not found'; end if;
end $$;

create or replace function admin_set_team_active(p_team uuid, p_active boolean, p_reason text default '') returns void
language plpgsql security definer set search_path = public as $$
declare t teams;
begin
  perform assert_admin();
  if not p_active and length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'A reason is required: the team will see it';
  end if;
  update teams
     set active = p_active,
         inactive_reason = case when p_active then '' else trim(p_reason) end,
         active_since = case when p_active and not active then now() else active_since end
   where id = p_team
  returning * into t;
  if not found then raise exception 'Team not found'; end if;
  if p_active then
    perform push_notification(t.event_id, 'team', t.id, null, 'happy', 'team_active',
      'The hunt is open for your team', 'The control room has activated your team. Good luck.');
  else
    perform push_notification(t.event_id, 'team', t.id, null, 'warning', 'on_hold',
      'Your team is on hold', trim(p_reason));
  end if;
end $$;

create or replace function admin_set_all_teams_active(p_event uuid, p_active boolean, p_reason text default '') returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  perform assert_admin();
  for r in select id from teams where event_id = p_event and active is distinct from p_active loop
    perform admin_set_team_active(r.id, p_active, p_reason);
  end loop;
end $$;

-- Asks every phone of a team (or of every active team) for a fresh fix and checks togetherness
-- 20 s later.
create or replace function admin_check_together(p_event uuid, p_team uuid default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  if not tracking_on(p_event) then
    raise exception 'Tracking is switched off. Turn it on to check togetherness.';
  end if;
  update teams
     set together_request_id = gen_random_uuid(), together_request_at = now()
   where event_id = p_event and active and (p_team is null or id = p_team);
end $$;

create or replace function admin_clear_excuse(p_member uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  update members set excuse = null, excuse_at = null, last_ping_at = now() where id = p_member;
end $$;

-- The roster: every team with its members, their last contact and the latest togetherness result.
create or replace function admin_roster(p_event uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record; v_on boolean; v_after int;
begin
  perform assert_admin();
  v_on := tracking_on(p_event);
  v_after := setting_int(p_event, 'offline_after_s', 180);
  if v_on then
    for r in select id from teams where event_id = p_event loop
      perform tick_tracking(r.id);
    end loop;
  end if;
  return jsonb_build_object(
    'tracking', v_on,
    'server_time', now(),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', t.id, 'name', t.name, 'active', t.active, 'inactive_reason', t.inactive_reason,
          'together_state', t.together_state, 'together_detail', t.together_detail,
          'together_checked_at', t.together_checked_at, 'together_request_at', t.together_request_at,
          'checking', t.together_request_at is not null
                      and coalesce(t.together_checked_at, 'epoch') < t.together_request_at
                      and now() < t.together_request_at + interval '45 seconds',
          'members', coalesce((
            select jsonb_agg(jsonb_build_object(
                'id', m.id, 'name', m.name, 'phone', m.phone, 'joined_at', m.created_at,
                'last_ping_at', m.last_ping_at, 'last_fix_at', m.last_fix_at,
                'excuse', m.excuse,
                'status', case
                  when m.excuse is not null then 'excused'
                  when not v_on then 'untracked'
                  when m.last_ping_at is null and member_silent_s(m, t) <= v_after then 'waiting'
                  when member_silent_s(m, t) > v_after then 'offline'
                  else 'online' end) order by m.created_at)
            from members m where m.team_id = t.id), '[]'::jsonb))
        order by t.name)
      from teams t where t.event_id = p_event), '[]'::jsonb));
end $$;

-- An announcement to everyone: every team and every volunteer.
create or replace function admin_announce(p_event uuid, p_title text, p_body text default '') returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  perform assert_admin();
  if length(trim(coalesce(p_title, ''))) = 0 then raise exception 'An announcement needs a title'; end if;
  insert into announcements (event_id, title, body) values (p_event, trim(p_title), coalesce(trim(p_body), ''));
  for r in select id from teams where event_id = p_event loop
    perform push_notification(p_event, 'team', r.id, null, 'info', 'announcement', trim(p_title), coalesce(trim(p_body), ''));
  end loop;
  for r in select id from locations where event_id = p_event loop
    perform push_notification(p_event, 'location', null, r.id, 'info', 'announcement', trim(p_title), coalesce(trim(p_body), ''));
  end loop;
end $$;

revoke execute on function
  tracking_on(uuid), member_silent_s(members, teams), evaluate_together(uuid), tick_tracking(uuid),
  tracking_snapshot(uuid, uuid)
from public, anon, authenticated;
revoke execute on function
  admin_set_tracking(uuid, boolean), admin_set_team_active(uuid, boolean, text),
  admin_set_all_teams_active(uuid, boolean, text), admin_check_together(uuid, uuid),
  admin_clear_excuse(uuid), admin_roster(uuid), admin_announce(uuid, text, text)
from public, anon;
grant execute on function
  admin_set_tracking(uuid, boolean), admin_set_team_active(uuid, boolean, text),
  admin_set_all_teams_active(uuid, boolean, text), admin_check_together(uuid, uuid),
  admin_clear_excuse(uuid), admin_roster(uuid), admin_announce(uuid, text, text)
to authenticated;
grant execute on function player_ping(uuid, double precision, double precision, double precision),
  player_set_excuse(uuid, uuid, text) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Superseded functions
-- ---------------------------------------------------------------------------------------------
-- a team on hold cannot act
create or replace function lock_team(p_token uuid) returns teams
language plpgsql security definer set search_path = public as $$
declare v_m members; v_team teams; v_live boolean;
begin
  v_m := member_ctx(p_token);
  select * into v_team from teams where id = v_m.team_id for update;
  if v_team.frozen and v_team.freeze_until is not null and v_team.freeze_until <= now() then
    perform tick_freezes();
    select * into v_team from teams where id = v_m.team_id;
  end if;
  if not v_team.active then
    raise exception 'Your team is on hold. %', v_team.inactive_reason;
  end if;
  select is_active into v_live from events where id = v_team.event_id;
  if not coalesce(v_live, false) then
    raise exception 'This hunt is not live';
  end if;
  return v_team;
end $$;

-- the team screen carries the team's status and the tracking snapshot
create or replace function player_state(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_m members; v_team teams; v_ev events; v_cl clusters; v_has_cl boolean;
  v_locs jsonb := '[]'::jsonb; v_active jsonb := null;
  v_att team_location_state; v_attloc locations; v_sec location_secrets;
  v_ahead int := 0; v_qrank int := 0; v_standing_ok boolean := false;
begin
  v_m := member_ctx(p_token);
  perform tick_freezes();
  select * into v_team from teams where id = v_m.team_id;
  select * into v_ev from events where id = v_team.event_id;
  select * into v_cl from clusters where event_id = v_ev.id and is_active;
  v_has_cl := found;

  if v_has_cl then
    select coalesce(jsonb_agg(q.j order by q.pos), '[]'::jsonb) into v_locs
    from (
      select
        l.position as pos,
        jsonb_build_object(
          'id', l.id,
          'label', 'Clue ' || l.rn,
          'access', l.access,
          'status', s.status,
          'clue', case when l.access = 'locked' then null else l.clue end,
          'overloaded', l.overloaded,
          'allow_power_unlock', l.allow_power_unlock,
          -- the last clue of a cluster is never opened by skipping
          'allow_skip_unlock', l.allow_skip_unlock and exists (
              select 1 from locations nx where nx.cluster_id = l.cluster_id and nx.position > l.position),
          'points_awarded', s.points_awarded,
          'skip_count', case when l.access = 'locked' then (
              select count(*) from locations pl
              where pl.cluster_id = l.cluster_id and pl.position < l.position
                and not exists (
                  select 1 from team_location_state z
                  where z.team_id = v_team.id and z.location_id = pl.id
                    and z.status in ('completed', 'skipped'))
            ) else 0 end,
          'hints', case when l.access = 'locked' then '[]'::jsonb else (
              select coalesce(jsonb_agg(jsonb_build_object(
                  'id', h.id,
                  'number', h.number,
                  'kind', h.kind,
                  'cost', coalesce((v_ev.settings -> 'hint_costs' ->> (least(greatest(h.number, 1), 4) - 1))::int, 0),
                  'revealed', th.id is not null,
                  'used_power', coalesce(th.used_power, false),
                  'url', case when th.id is not null then h.url end,
                  'body', case when th.id is not null then h.body end
                ) order by h.number), '[]'::jsonb)
              from hints h
              left join team_hints th on th.hint_id = h.id and th.team_id = v_team.id
              where h.location_id = l.id and (case when h.kind = 'text' then h.body else h.url end) <> ''
            ) end
        ) as j
      from (
        select x.*,
               row_number() over (order by x.position) as rn,
               location_access(v_team.id, x.id) as access
        from locations x
        where x.cluster_id = v_cl.id
      ) l
      left join team_location_state s on s.team_id = v_team.id and s.location_id = l.id
    ) q;
  end if;

  select * into v_att from team_location_state
  where team_id = v_team.id and status in ('heading', 'reached', 'serving');
  if found then
    select * into v_attloc from locations where id = v_att.location_id;
    select * into v_sec from location_secrets where location_id = v_att.location_id;
    select count(*) into v_ahead
    from team_location_state o
    where o.location_id = v_att.location_id and o.team_id <> v_team.id
      and not (select ot.frozen from teams ot where ot.id = o.team_id)
      and (o.status = 'serving'
           or (o.status = 'reached' and (v_att.status = 'heading' or o.queue_pos < v_att.queue_pos)));
    if v_att.status = 'reached' then
      select count(*) + 1 into v_qrank
      from team_location_state o
      where o.location_id = v_att.location_id and o.status = 'reached' and o.queue_pos < v_att.queue_pos
        and not (select ot.frozen from teams ot where ot.id = o.team_id);
    end if;
    v_active := jsonb_build_object(
      'location_id', v_att.location_id,
      'label', 'Clue ' || (select count(*) from locations z
                           where z.cluster_id = v_attloc.cluster_id and z.position <= v_attloc.position),
      'status', v_att.status,
      'ahead', v_ahead,
      'queue_rank', v_qrank,
      'eta_minutes', v_ahead * coalesce(v_sec.expected_minutes, 10),
      'expected_minutes', coalesce(v_sec.expected_minutes, 10),
      'overloaded', v_attloc.overloaded,
      'help_requested', v_att.help_requested,
      'priority', v_att.priority,
      'verify', (v_attloc.lat is not null and v_attloc.lng is not null
                 and setting_int(v_ev.id, 'location_check', 1) = 1),
      'mission', case when v_att.status = 'serving'
                 then jsonb_build_object('title', v_sec.mission_title, 'details', v_sec.mission_details) end
    );
  end if;

  v_standing_ok := v_has_cl
    and v_cl.position = coalesce((v_ev.settings ->> 'standing_cluster_position')::int, 1)
    and v_team.standing_used < coalesce((v_ev.settings ->> 'standing_max_uses')::int, 2);

  return jsonb_build_object(
    'member', jsonb_build_object('id', v_m.id, 'name', v_m.name, 'phone', v_m.phone),
    'team', jsonb_build_object(
      'id', v_team.id, 'name', v_team.name, 'founder_name', v_team.founder_name,
      'whatsapp_url', v_team.whatsapp_url, 'frozen', v_team.frozen, 'freeze_until', v_team.freeze_until,
      'active', v_team.active, 'inactive_reason', v_team.inactive_reason,
      'points', team_points(v_team.id)),
    'event', jsonb_build_object(
      'id', v_ev.id, 'name', v_ev.name, 'is_active', v_ev.is_active, 'settings', v_ev.settings),
    'cluster', case when v_has_cl
      then jsonb_build_object('id', v_cl.id, 'name', v_cl.name, 'position', v_cl.position) end,
    'locations', v_locs,
    'active', v_active,
    'powers', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', tp.id, 'key', p.key, 'name', p.name, 'description', p.description,
          'uses_left', tp.uses_left, 'uses_total', tp.uses_total) order by p.name), '[]'::jsonb)
      from team_powers tp join powers p on p.id = tp.power_id
      where tp.team_id = v_team.id),
    'standing', jsonb_build_object(
      'used', v_team.standing_used,
      'max', coalesce((v_ev.settings ->> 'standing_max_uses')::int, 2),
      'available', v_standing_ok),
    'reach', (
      select jsonb_build_object(
        'check_id', c.id, 'location_id', c.location_id, 'expires_at', c.expires_at,
        'status', case when c.status = 'pending' and c.expires_at < now() then 'failed' else c.status end)
      from reach_checks c
      where c.team_id = v_team.id
      order by c.started_at desc limit 1),
    'freezes', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', pf.id, 'target', tt.name, 'status', pf.status, 'ends_at', pf.ends_at) order by pf.created_at), '[]'::jsonb)
      from power_freezes pf join teams tt on tt.id = pf.target_team_id
      where pf.by_team_id = v_team.id and pf.status in ('pending', 'active')),
    'tracking', tracking_snapshot(v_team.id, v_m.id),
    'snatch_pending', exists (select 1 from snatches where team_id = v_team.id and status = 'pending'),
    'notifications', (
      select coalesce(jsonb_agg(n.j order by n.id desc), '[]'::jsonb)
      from (
        select id, jsonb_build_object(
          'id', id, 'mood', mood, 'kind', kind, 'title', title, 'body', body,
          'created_at', created_at, 'data', data) as j
        from notifications
        where audience = 'team' and team_id = v_team.id
        order by id desc limit 40
      ) n)
  );
end $$;

-- no position is stored while tracking is off
create or replace function player_report_map_position(
  p_token uuid, p_lat double precision, p_lng double precision, p_accuracy double precision
) returns void
language plpgsql security definer set search_path = public as $$
declare v_m members;
begin
  v_m := member_ctx(p_token);
  if not tracking_on(v_m.event_id) then
    return;
  end if;
  if p_lat is null or p_lng is null or abs(p_lat) > 90 or abs(p_lng) > 180 then
    return;
  end if;
  insert into member_positions (member_id, event_id, team_id, lat, lng, accuracy, updated_at)
  values (v_m.id, v_m.event_id, v_m.team_id, p_lat, p_lng, p_accuracy, now())
  on conflict (member_id) do update
    set lat = excluded.lat, lng = excluded.lng, accuracy = excluded.accuracy, updated_at = now();
end $$;

-- reset also reopens teams and forgets pings and excuses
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
  update members   set freeze_lat = null, freeze_lng = null where event_id = p_event;
  update teams set active = true, inactive_reason = '', active_since = now(), together_state = 'unknown',
                   together_detail = null, together_request_id = null, together_request_at = null,
                   together_checked_at = null, together_alerted_at = null
   where event_id = p_event;
  update members set last_ping_at = null, last_fix_at = null, last_lat = null, last_lng = null,
                     last_accuracy = null, excuse = null, excuse_at = null
   where event_id = p_event;
  update locations set overloaded = false                where event_id = p_event;
  update clusters  set is_active = false                 where event_id = p_event;
  update volunteers set location_id = null
   where location_id in (select id from locations where event_id = p_event);
end $$;

grant execute on function admin_reset_event(uuid) to authenticated;
