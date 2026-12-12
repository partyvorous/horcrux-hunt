-- Location verification ("we have reached") and movement tracking while frozen.
--
-- How it works
--   * Each location gets coordinates + a radius. Locations without coordinates, or events with
--     location_check = 0, accept a tap as before.
--   * Tapping "reached" sends the device position. The server accepts when enough team members
--     (reach_min_members, default 1) are within radius, allowing for GPS accuracy (capped at 100 m).
--   * If the tapping device cannot prove it, a 25 second check stays open. Teammates' open apps
--     see it through player_state and report their own position.
--   * If nobody qualifies in time the check fails and the team can ask the control room for help.
--   * While frozen, open apps report positions. Moving beyond freeze_radius_m from a member's own
--     baseline costs freeze_penalty points, at most once per freeze_cooldown_s.

alter table locations
  add column lat double precision,
  add column lng double precision,
  add column radius_m int not null default 150;

alter table teams add column freeze_penalized_at timestamptz;
alter table members
  add column freeze_lat double precision,
  add column freeze_lng double precision;

create table reach_checks (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references events (id) on delete cascade,
  team_id     uuid not null references teams (id) on delete cascade,
  location_id uuid not null references locations (id) on delete cascade,
  status      text not null default 'pending' check (status in ('pending', 'passed', 'failed')),
  started_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index reach_checks_team on reach_checks (team_id, started_at desc);

create table position_reports (
  id         bigserial primary key,
  event_id   uuid not null references events (id) on delete cascade,
  team_id    uuid not null references teams (id) on delete cascade,
  member_id  uuid not null references members (id) on delete cascade,
  check_id   uuid references reach_checks (id) on delete cascade,
  lat        double precision not null,
  lng        double precision not null,
  accuracy   double precision,
  kind       text not null default 'reach',
  created_at timestamptz not null default now()
);
create index position_reports_check on position_reports (check_id, member_id, created_at desc);

alter table reach_checks enable row level security;
alter table position_reports enable row level security;
create policy admin_all on reach_checks for all to authenticated using (true) with check (true);
create policy admin_all on position_reports for all to authenticated using (true) with check (true);
create trigger bc_reach after insert or update or delete on reach_checks
  for each row execute function broadcast_change('team');

-- New settings keys (0/1 for flags). Existing events are back-filled.
alter table events alter column settings set default jsonb_build_object(
  'initial_points', 500,
  'hint_costs', jsonb_build_array(10, 20, 30, 50),
  'skip_penalty', 40,
  'standing_max_uses', 2,
  'standing_cluster_position', 1,
  'snatch_total', 100,
  'snatch_max_per_team', 50,
  'location_check', 1,
  'reach_min_members', 1,
  'freeze_penalty', 20,
  'freeze_radius_m', 40,
  'freeze_cooldown_s', 120
);
update events set settings = jsonb_build_object(
  'location_check', 1, 'reach_min_members', 1, 'freeze_penalty', 20,
  'freeze_radius_m', 40, 'freeze_cooldown_s', 120) || settings
where true;

-- ---------------------------------------------------------------------------------------------
-- Geometry + verification
-- ---------------------------------------------------------------------------------------------
create or replace function geo_distance_m(
  lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision
) returns double precision
language sql immutable as $$
  select 2 * 6371000 * asin(least(1, sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2)
    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2))))
$$;

-- Passes the check once enough distinct members have reported a position inside the radius.
create or replace function evaluate_reach_check(p_check uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c reach_checks; loc locations; v_min int; v_ok int;
begin
  select * into c from reach_checks where id = p_check for update;
  if not found then return 'failed'; end if;
  if c.status <> 'pending' then return c.status; end if;
  select * into loc from locations where id = c.location_id;
  v_min := greatest(setting_int(c.event_id, 'reach_min_members', 1), 1);

  select count(*) into v_ok
  from (
    select distinct on (r.member_id) r.lat, r.lng, r.accuracy
    from position_reports r
    where r.check_id = c.id
    order by r.member_id, r.created_at desc
  ) latest
  where greatest(geo_distance_m(latest.lat, latest.lng, loc.lat, loc.lng)
                 - least(coalesce(latest.accuracy, 0), 100), 0) <= loc.radius_m;

  if v_ok >= v_min then
    update reach_checks set status = 'passed' where id = c.id;
    begin
      perform mark_team_reached(c.team_id, 'location check');
    exception when others then
      null; -- the team already cancelled or was moved on
    end;
    return 'passed';
  end if;
  if c.expires_at < now() then
    update reach_checks set status = 'failed' where id = c.id;
    return 'failed';
  end if;
  return 'pending';
end $$;

create or replace function player_request_reach(
  p_token uuid, p_lat double precision, p_lng double precision, p_accuracy double precision
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_team teams; v_m members; v_st team_location_state; v_loc locations; v_check reach_checks;
  v_status text; v_dist double precision;
begin
  v_team := lock_team(p_token);
  perform assert_not_frozen(v_team);
  v_m := member_ctx(p_token);

  select * into v_st from team_location_state where team_id = v_team.id and status = 'heading';
  if not found then
    raise exception 'Your team is not heading to a location';
  end if;
  select * into v_loc from locations where id = v_st.location_id;

  if v_loc.lat is null or v_loc.lng is null or setting_int(v_team.event_id, 'location_check', 1) <> 1 then
    perform mark_team_reached(v_team.id, 'player');
    return jsonb_build_object('status', 'passed', 'verified', false);
  end if;

  select * into v_check from reach_checks
  where team_id = v_team.id and location_id = v_loc.id and status = 'pending' and expires_at > now()
  order by started_at desc limit 1;
  if not found then
    insert into reach_checks (event_id, team_id, location_id, expires_at)
    values (v_team.event_id, v_team.id, v_loc.id, now() + interval '25 seconds')
    returning * into v_check;
  end if;

  if p_lat is not null and p_lng is not null then
    insert into position_reports (event_id, team_id, member_id, check_id, lat, lng, accuracy, kind)
    values (v_team.event_id, v_team.id, v_m.id, v_check.id, p_lat, p_lng, p_accuracy, 'reach');
    v_dist := geo_distance_m(p_lat, p_lng, v_loc.lat, v_loc.lng);
  end if;

  v_status := evaluate_reach_check(v_check.id);
  return jsonb_build_object(
    'status', v_status, 'verified', true, 'check_id', v_check.id,
    'distance_m', case when v_dist is null then null else round(v_dist) end,
    'radius_m', v_loc.radius_m);
end $$;

-- Teammates' open apps answer a pending check with their own position.
create or replace function player_report_position(
  p_token uuid, p_check uuid, p_lat double precision, p_lng double precision, p_accuracy double precision
) returns text
language plpgsql security definer set search_path = public as $$
declare v_m members; c reach_checks;
begin
  v_m := member_ctx(p_token);
  select * into c from reach_checks
  where id = p_check and team_id = v_m.team_id and status = 'pending' and expires_at > now();
  if not found then
    return 'closed';
  end if;
  insert into position_reports (event_id, team_id, member_id, check_id, lat, lng, accuracy, kind)
  values (c.event_id, c.team_id, v_m.id, c.id, p_lat, p_lng, p_accuracy, 'reach');
  return evaluate_reach_check(c.id);
end $$;

-- Called repeatedly by open apps while the team is frozen.
create or replace function player_report_freeze_position(
  p_token uuid, p_lat double precision, p_lng double precision, p_accuracy double precision
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_m members; v_team teams; v_moved double precision; v_pen int; v_cool int;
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
  if v_pen > 0 and (v_team.freeze_penalized_at is null
      or v_team.freeze_penalized_at < now() - make_interval(secs => v_cool)) then
    perform add_points(v_team.id, -v_pen, 'freeze', 'Moved while frozen');
    perform push_notification(v_team.event_id, 'team', v_team.id, null, 'warning', 'freeze_penalty',
      'You moved while frozen', v_pen || ' points deducted. Stay where you are until the freeze lifts.');
    update teams set freeze_penalized_at = now() where id = v_team.id;
  end if;
  update members set freeze_lat = p_lat, freeze_lng = p_lng where id = v_m.id; -- new baseline
  return jsonb_build_object('frozen', true, 'moved', true);
end $$;

revoke execute on function evaluate_reach_check(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Superseded functions (same as 0002/0004 plus location awareness)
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
    'reach', (
      select jsonb_build_object(
        'check_id', c.id, 'location_id', c.location_id, 'expires_at', c.expires_at,
        'status', case when c.status = 'pending' and c.expires_at < now() then 'failed' else c.status end)
      from reach_checks c
      where c.team_id = v_team.id
      order by c.started_at desc limit 1),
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

create or replace function admin_set_frozen(p_team uuid, p_frozen boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_event uuid;
begin
  perform assert_admin();
  update teams set frozen = p_frozen where id = p_team returning event_id into v_event;
  if v_event is null then raise exception 'Team not found'; end if;
  -- every freeze or unfreeze starts a fresh movement baseline
  update members set freeze_lat = null, freeze_lng = null where team_id = p_team;
  update teams set freeze_penalized_at = null where id = p_team;
  if p_frozen then
    perform push_notification(v_event, 'team', p_team, null, 'warning', 'frozen',
      'Your team is frozen', 'Your team cannot move until the freeze is disabled.');
  else
    perform push_notification(v_event, 'team', p_team, null, 'info', 'unfrozen',
      'Freeze lifted', 'Your team may move again.');
  end if;
end $$;

create or replace function admin_reset_event(p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  delete from position_reports    where event_id = p_event;
  delete from reach_checks        where event_id = p_event;
  delete from snatches            where event_id = p_event;
  delete from notifications       where event_id = p_event;
  delete from team_hints          where event_id = p_event;
  delete from team_location_state where event_id = p_event;
  delete from team_powers         where event_id = p_event;
  delete from ledger              where event_id = p_event;
  update teams     set frozen = false, standing_used = 0, freeze_penalized_at = null where event_id = p_event;
  update members   set freeze_lat = null, freeze_lng = null where event_id = p_event;
  update locations set overloaded = false                where event_id = p_event;
  update clusters  set is_active = false                 where event_id = p_event;
  update volunteers set location_id = null
   where location_id in (select id from locations where event_id = p_event);
end $$;

create or replace function admin_clone_event(p_src uuid, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_new uuid; c record; l record; v_cl uuid; v_loc uuid;
begin
  perform assert_admin();
  if length(trim(coalesce(p_name, ''))) = 0 then raise exception 'Name the new event'; end if;

  insert into events (name, settings)
  select trim(p_name), settings from events where id = p_src
  returning id into v_new;
  if v_new is null then raise exception 'Source event not found'; end if;

  -- the insert trigger seeded default powers; align them with the source
  update powers np
     set name = sp.name, description = sp.description,
         default_price = sp.default_price, default_uses = sp.default_uses
    from powers sp
   where sp.event_id = p_src and sp.key = np.key and np.event_id = v_new;

  for c in select * from clusters where event_id = p_src order by position loop
    insert into clusters (event_id, name, position, is_active)
    values (v_new, c.name, c.position, false) returning id into v_cl;

    for l in select * from locations where cluster_id = c.id order by position loop
      insert into locations (event_id, cluster_id, name, position, clue, map_url,
                             is_locked, allow_power_unlock, allow_skip_unlock, lat, lng, radius_m)
      values (v_new, v_cl, l.name, l.position, l.clue, l.map_url,
              l.is_locked, l.allow_power_unlock, l.allow_skip_unlock, l.lat, l.lng, l.radius_m)
      returning id into v_loc;

      insert into location_secrets (location_id, password, mission_title, mission_details,
                                    expected_minutes, max_points)
      select v_loc, password, mission_title, mission_details, expected_minutes, max_points
      from location_secrets where location_id = l.id;

      insert into hints (location_id, number, kind, url)
      select v_loc, number, kind, url from hints where location_id = l.id;
    end loop;
  end loop;
  return v_new;
end $$;
