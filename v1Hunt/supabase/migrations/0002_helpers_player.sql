-- Internal helpers + player-facing RPCs

-- ---------------------------------------------------------------------------------------------
-- Internal helpers (execute is revoked from API roles at the bottom of this file)
-- ---------------------------------------------------------------------------------------------
create or replace function assert_admin() returns void
language plpgsql stable as $$
begin
  if auth.uid() is null then
    raise exception 'Control room access required';
  end if;
end $$;

create or replace function active_event_id() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v uuid;
begin
  select id into v from events where is_active;
  if v is null then
    raise exception 'No hunt is live right now';
  end if;
  return v;
end $$;

create or replace function member_ctx(p_token uuid) returns members
language plpgsql stable security definer set search_path = public as $$
declare v members;
begin
  select * into v from members where token = p_token;
  if not found then
    raise exception 'Session expired. Please log in again.';
  end if;
  return v;
end $$;

-- Locks the caller's team row (serialises concurrent actions of one team) and checks the hunt is live.
create or replace function lock_team(p_token uuid) returns teams
language plpgsql security definer set search_path = public as $$
declare v_m members; v_team teams; v_live boolean;
begin
  v_m := member_ctx(p_token);
  select * into v_team from teams where id = v_m.team_id for update;
  select is_active into v_live from events where id = v_team.event_id;
  if not coalesce(v_live, false) then
    raise exception 'This hunt is not live';
  end if;
  return v_team;
end $$;

create or replace function assert_not_frozen(p_team teams) returns void
language plpgsql stable as $$
begin
  if p_team.frozen then
    raise exception 'Your team is frozen. Wait for the control room to lift the freeze.';
  end if;
end $$;

create or replace function team_points(p_team uuid) returns int
language sql stable security definer set search_path = public as $$
  select (coalesce((e.settings ->> 'initial_points')::int, 0)
          + coalesce((select sum(l.delta) from ledger l where l.team_id = t.id), 0))::int
  from teams t join events e on e.id = t.event_id
  where t.id = p_team
$$;

create or replace function setting_int(p_event uuid, p_key text, p_default int) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select (settings ->> p_key)::int from events where id = p_event), p_default)
$$;

create or replace function push_notification(
  p_event uuid, p_audience text, p_team uuid, p_location uuid,
  p_mood text, p_kind text, p_title text, p_body text, p_data jsonb default '{}'::jsonb
) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (event_id, audience, team_id, location_id, mood, kind, title, body, data)
  values (p_event, p_audience, p_team, p_location, p_mood, p_kind, p_title, p_body, coalesce(p_data, '{}'::jsonb));
end $$;

create or replace function add_points(
  p_team uuid, p_delta int, p_kind text, p_reason text, p_by text default 'system'
) returns void
language plpgsql security definer set search_path = public as $$
declare v_event uuid;
begin
  select event_id into v_event from teams where id = p_team;
  insert into ledger (event_id, team_id, delta, kind, reason, created_by)
  values (v_event, p_team, p_delta, p_kind, coalesce(p_reason, ''), p_by);
end $$;

-- 'done' | 'active' | 'open' | 'locked' for one team + location
create or replace function location_access(p_team uuid, p_loc uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare l locations; s text; unfinished int;
begin
  select * into l from locations where id = p_loc;
  select status into s from team_location_state where team_id = p_team and location_id = p_loc;
  if s in ('completed', 'skipped') then return 'done'; end if;
  if s in ('heading', 'reached', 'serving') then return 'active'; end if;
  if s = 'unlocked' or not l.is_locked then return 'open'; end if;
  select count(*) into unfinished
  from locations pl
  where pl.cluster_id = l.cluster_id
    and pl.position < l.position
    and not exists (
      select 1 from team_location_state x
      where x.team_id = p_team and x.location_id = pl.id and x.status in ('completed', 'skipped'));
  if unfinished = 0 then return 'open'; end if;
  return 'locked';
end $$;

create or replace function ranking_json(p_event uuid, p_me uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'rank', q.rn, 'team_id', q.team_id, 'name', q.name, 'points', q.points,
           'is_me', q.team_id = p_me) order by q.rn, q.name), '[]'::jsonb)
  from (
    select s.team_id, s.name, s.points, rank() over (order by s.points desc) as rn
    from team_standings s where s.event_id = p_event
  ) q
$$;

-- Moves a team from "heading" to "reached" (= joins the queue). Used by the player and by admins.
create or replace function mark_team_reached(p_team uuid, p_by text) returns void
language plpgsql security definer set search_path = public as $$
declare v_st team_location_state; v_pos double precision; v_name text;
begin
  select * into v_st from team_location_state
  where team_id = p_team and status = 'heading' for update;
  if not found then
    raise exception 'This team is not heading to a location';
  end if;
  select coalesce(max(queue_pos), 0) + 1 into v_pos
  from team_location_state
  where location_id = v_st.location_id and status in ('reached', 'serving');
  update team_location_state
     set status = 'reached', reached_at = now(), queue_pos = v_pos,
         help_requested = false, updated_at = now()
   where id = v_st.id;
  select name into v_name from teams where id = p_team;
  perform push_notification(v_st.event_id, 'location', null, v_st.location_id, 'info', 'reached',
    v_name || ' has reached your location',
    v_name || ' joined your queue' || case when p_by <> 'player' then ' (confirmed by ' || p_by || ').' else '.' end,
    jsonb_build_object('team_id', p_team));
end $$;

-- Takes a team out of heading/reached. Unlocked-by-power/skip locations fall back to "unlocked".
create or replace function release_attempt(p_state uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_st team_location_state; v_name text;
begin
  select * into v_st from team_location_state where id = p_state for update;
  if not found or v_st.status not in ('heading', 'reached', 'serving') then
    raise exception 'Nothing to leave';
  end if;
  select name into v_name from teams where id = v_st.team_id;
  if v_st.unlocked_by is not null then
    update team_location_state
       set status = 'unlocked', queue_pos = null, heading_at = null, reached_at = null,
           serving_at = null, help_requested = false, updated_at = now()
     where id = v_st.id;
  else
    delete from team_location_state where id = v_st.id;
  end if;
  perform push_notification(v_st.event_id, 'location', null, v_st.location_id, 'info', 'left',
    v_name || ' left', v_name || ' ' || p_reason, jsonb_build_object('team_id', v_st.team_id));
end $$;

-- ---------------------------------------------------------------------------------------------
-- Player: login
-- ---------------------------------------------------------------------------------------------
create or replace function public_teams() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'event_name', (select name from events where is_active),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'founder_name', t.founder_name)
                       order by t.name)
      from teams t join events e on e.id = t.event_id where e.is_active), '[]'::jsonb))
$$;

create or replace function player_login(p_name text, p_phone text, p_team uuid, p_password text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_event uuid := active_event_id();
  v_team teams;
  v_m members;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
begin
  if length(trim(coalesce(p_name, ''))) < 2 then
    raise exception 'Please enter your name';
  end if;
  if length(v_phone) < 7 then
    raise exception 'Please enter a valid contact number';
  end if;
  select * into v_team from teams where id = p_team and event_id = v_event;
  if not found then
    raise exception 'Team not found';
  end if;
  if trim(v_team.password) = '' then
    raise exception 'The team password has not been set yet. Please contact the control room.';
  end if;
  if lower(trim(v_team.password)) <> lower(trim(coalesce(p_password, ''))) then
    raise exception 'Incorrect team password';
  end if;

  select * into v_m from members where event_id = v_event and phone = v_phone;
  if found then
    if v_m.team_id <> v_team.id then
      raise exception 'This number is already registered with another team';
    end if;
    update members set name = trim(p_name) where id = v_m.id;
    return v_m.token;
  end if;

  insert into members (event_id, team_id, name, phone)
  values (v_event, v_team.id, trim(p_name), v_phone)
  returning * into v_m;
  return v_m.token;
end $$;

-- ---------------------------------------------------------------------------------------------
-- Player: dashboard snapshot (everything the UI needs, nothing it must not see)
-- ---------------------------------------------------------------------------------------------
create or replace function player_state(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_m members; v_team teams; v_ev events; v_cl clusters; v_has_cl boolean;
  v_locs jsonb := '[]'::jsonb; v_active jsonb := null;
  v_att team_location_state; v_attloc locations; v_sec location_secrets;
  v_ahead int := 0; v_qrank int := 0; v_standing_ok boolean := false;
begin
  v_m := member_ctx(p_token);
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
          'allow_skip_unlock', l.allow_skip_unlock,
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
                  'url', case when th.id is not null then h.url end
                ) order by h.number), '[]'::jsonb)
              from hints h
              left join team_hints th on th.hint_id = h.id and th.team_id = v_team.id
              where h.location_id = l.id and h.url <> ''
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
      and (o.status = 'serving'
           or (o.status = 'reached' and (v_att.status = 'heading' or o.queue_pos < v_att.queue_pos)));
    if v_att.status = 'reached' then
      select count(*) + 1 into v_qrank
      from team_location_state o
      where o.location_id = v_att.location_id and o.status = 'reached' and o.queue_pos < v_att.queue_pos;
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
      'whatsapp_url', v_team.whatsapp_url, 'frozen', v_team.frozen,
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

-- ---------------------------------------------------------------------------------------------
-- Player: quest flow
-- ---------------------------------------------------------------------------------------------
create or replace function player_start_heading(p_token uuid, p_location uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_team teams; v_loc locations;
begin
  v_team := lock_team(p_token);
  perform assert_not_frozen(v_team);

  select l.* into v_loc
  from locations l join clusters c on c.id = l.cluster_id
  where l.id = p_location and l.event_id = v_team.event_id and c.is_active;
  if not found then
    raise exception 'That location is not part of the active cluster';
  end if;
  if exists (select 1 from team_location_state
             where team_id = v_team.id and status in ('heading', 'reached', 'serving')) then
    raise exception 'Your team is already on a quest. Finish or leave it first.';
  end if;
  if location_access(v_team.id, v_loc.id) <> 'open' then
    raise exception 'That location is not available to your team';
  end if;

  insert into team_location_state (event_id, team_id, location_id, status, heading_at)
  values (v_team.event_id, v_team.id, v_loc.id, 'heading', now())
  on conflict (team_id, location_id) do update
    set status = 'heading', heading_at = now(), help_requested = false,
        queue_pos = null, updated_at = now();

  perform push_notification(v_team.event_id, 'location', null, v_loc.id, 'warning', 'incoming',
    v_team.name || ' is on the way',
    v_team.name || ' is now planning to visit your location. Please manage accordingly.',
    jsonb_build_object('team_id', v_team.id));

  if v_loc.overloaded then
    perform push_notification(v_team.event_id, 'team', v_team.id, null, 'warning', 'overload',
      'Overload warning',
      'The volunteer at this location reports heavy traffic. Expect a long wait. You may still attempt it.');
  end if;
end $$;

create or replace function player_mark_reached(p_token uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_team teams;
begin
  v_team := lock_team(p_token);
  perform assert_not_frozen(v_team);
  -- Location verification is intentionally stubbed: a tap is accepted. Plug a GPS check in here.
  perform mark_team_reached(v_team.id, 'player');
end $$;

create or replace function player_leave(p_token uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_team teams; v_st team_location_state;
begin
  v_team := lock_team(p_token);
  perform assert_not_frozen(v_team);
  select * into v_st from team_location_state
  where team_id = v_team.id and status in ('heading', 'reached', 'serving');
  if not found then
    raise exception 'You are not on a quest';
  end if;
  if v_st.status = 'serving' then
    raise exception 'A volunteer is serving your team. You cannot leave now.';
  end if;
  perform release_attempt(v_st.id, 'left the queue.');
end $$;

create or replace function player_request_help(p_token uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_team teams; v_st team_location_state;
begin
  v_team := lock_team(p_token);
  select * into v_st from team_location_state where team_id = v_team.id and status = 'heading';
  if not found then
    raise exception 'Help is only available while heading to a location';
  end if;
  update team_location_state set help_requested = true, updated_at = now() where id = v_st.id;
  perform push_notification(v_team.event_id, 'admin', v_team.id, v_st.location_id, 'warning', 'help',
    v_team.name || ' needs help',
    'Please check the WhatsApp group: ' || v_team.name || ' says they reached but is not marked reached.',
    jsonb_build_object('team_id', v_team.id, 'team_name', v_team.name,
                       'location_id', v_st.location_id, 'whatsapp_url', v_team.whatsapp_url));
end $$;

-- ---------------------------------------------------------------------------------------------
-- Player: hints, powers, skip, standing, snatch
-- ---------------------------------------------------------------------------------------------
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

create or replace function player_use_early_unlock(p_token uuid, p_location uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_team teams; v_loc locations; v_tp team_powers;
begin
  v_team := lock_team(p_token);
  perform assert_not_frozen(v_team);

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

-- Unlock a sealed clue by skipping every unfinished location before it. Each skip costs points
-- and the skipped locations can never be attempted again.
create or replace function player_skip_unlock(p_token uuid, p_location uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_team teams; v_loc locations; v_pen int; v_n int := 0; r record; v_rn int;
begin
  v_team := lock_team(p_token);
  perform assert_not_frozen(v_team);

  select l.* into v_loc
  from locations l join clusters c on c.id = l.cluster_id
  where l.id = p_location and l.event_id = v_team.event_id and c.is_active;
  if not found then raise exception 'That location is not part of the active cluster'; end if;
  if not v_loc.allow_skip_unlock then
    raise exception 'This clue cannot be opened by skipping';
  end if;
  if location_access(v_team.id, v_loc.id) <> 'locked' then
    raise exception 'This clue is not sealed';
  end if;
  if exists (select 1 from team_location_state
             where team_id = v_team.id and status in ('heading', 'reached', 'serving')) then
    raise exception 'Finish or leave your current quest first';
  end if;

  v_pen := setting_int(v_team.event_id, 'skip_penalty', 40);

  for r in
    select pl.id, pl.position
    from locations pl
    where pl.cluster_id = v_loc.cluster_id and pl.position < v_loc.position
      and not exists (
        select 1 from team_location_state x
        where x.team_id = v_team.id and x.location_id = pl.id and x.status in ('completed', 'skipped'))
    order by pl.position
  loop
    select count(*) into v_rn from locations z
     where z.cluster_id = v_loc.cluster_id and z.position <= r.position;
    insert into team_location_state (event_id, team_id, location_id, status)
    values (v_team.event_id, v_team.id, r.id, 'skipped')
    on conflict (team_id, location_id) do update set status = 'skipped', updated_at = now();
    perform add_points(v_team.id, -v_pen, 'skip', 'Skipped Clue ' || v_rn);
    v_n := v_n + 1;
  end loop;

  if v_n = 0 then
    raise exception 'Nothing to skip';
  end if;

  insert into team_location_state (event_id, team_id, location_id, status, unlocked_by)
  values (v_team.event_id, v_team.id, v_loc.id, 'unlocked', 'skip')
  on conflict (team_id, location_id) do update
    set status = 'unlocked', unlocked_by = 'skip', updated_at = now();

  perform push_notification(v_team.event_id, 'team', v_team.id, null, 'warning', 'skip',
    'Clues skipped',
    v_n || ' clue(s) skipped. ' || (v_n * v_pen) || ' points deducted. Skipped clues cannot be attempted again.');
  return v_n;
end $$;

create or replace function player_reveal_standing(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_team teams; v_ev events; v_cl clusters;
begin
  v_team := lock_team(p_token);
  perform assert_not_frozen(v_team);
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
  return ranking_json(v_team.event_id, v_team.id);
end $$;

create or replace function player_snatch_begin(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_team teams; v_sn snatches; v_tp team_powers;
begin
  v_team := lock_team(p_token);
  perform assert_not_frozen(v_team);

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
  perform assert_not_frozen(v_team);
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

-- ---------------------------------------------------------------------------------------------
-- Lock internal helpers away from the public API
-- ---------------------------------------------------------------------------------------------
revoke execute on function
  active_event_id(), member_ctx(uuid), lock_team(uuid), assert_not_frozen(teams),
  team_points(uuid), setting_int(uuid, text, int),
  push_notification(uuid, text, uuid, uuid, text, text, text, text, jsonb),
  add_points(uuid, int, text, text, text), location_access(uuid, uuid),
  ranking_json(uuid, uuid), mark_team_reached(uuid, text), release_attempt(uuid, text)
from public, anon, authenticated;
