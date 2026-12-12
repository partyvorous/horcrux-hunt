-- The Marauder's Map: a live map of every team, open to everyone.
--
-- Positions are only collected while somebody is looking:
--   * a viewer's map calls player_map / volunteer_map / admin_map every 10 s. Each call sends a
--     'watch' broadcast on the public 'map' topic.
--   * every open player app listens for 'watch' and, for the next 25 s, reports its position every
--     10 s (player_report_map_position). When nobody is watching, nobody is tracked.
--   * players see rival teams fuzzed by 60 to 120 m. Their own team, volunteers and admins see exact spots.
--   * the map shows footsteps only: no locations, volunteers or place names are ever sent.

create table member_positions (
  member_id  uuid primary key references members (id) on delete cascade,
  event_id   uuid not null references events (id) on delete cascade,
  team_id    uuid not null references teams (id) on delete cascade,
  lat        double precision not null,
  lng        double precision not null,
  accuracy   double precision,
  updated_at timestamptz not null default now()
);
create index member_positions_event on member_positions (event_id, team_id, updated_at desc);

alter table member_positions enable row level security;
create policy admin_all on member_positions for all to authenticated using (true) with check (true);

create or replace function map_ping() returns void
language plpgsql security definer set search_path = public, realtime as $$
begin
  begin
    perform realtime.send('{}'::jsonb, 'watch', 'map', false);
  exception when others then
    null;
  end;
end $$;

-- Offsets a position by 60 to 120 m in a direction that stays fixed for five minutes, so repeated
-- polling cannot average the noise away.
create or replace function fuzz_position(p_team uuid, p_lat double precision, p_lng double precision)
returns double precision[]
language plpgsql stable as $$
declare
  h bigint := hashtext(p_team::text || floor(extract(epoch from now()) / 300)::text)::bigint;
  ang double precision := ((abs(h) % 3600) / 10.0) * pi() / 180.0;
  dist double precision := 60 + ((abs(h) / 3600) % 61);
begin
  return array[
    p_lat + dist * cos(ang) / 111320.0,
    p_lng + dist * sin(ang) / (111320.0 * cos(radians(p_lat)))
  ];
end $$;

create or replace function player_report_map_position(
  p_token uuid, p_lat double precision, p_lng double precision, p_accuracy double precision
) returns void
language plpgsql security definer set search_path = public as $$
declare v_m members;
begin
  v_m := member_ctx(p_token);
  if p_lat is null or p_lng is null or abs(p_lat) > 90 or abs(p_lng) > 180 then
    return;
  end if;
  insert into member_positions (member_id, event_id, team_id, lat, lng, accuracy, updated_at)
  values (v_m.id, v_m.event_id, v_m.team_id, p_lat, p_lng, p_accuracy, now())
  on conflict (member_id) do update
    set lat = excluded.lat, lng = excluded.lng, accuracy = excluded.accuracy, updated_at = now();
end $$;

create or replace function player_map(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_m members;
begin
  v_m := member_ctx(p_token);
  perform map_ping();
  return jsonb_build_object(
    'server_time', now(),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object(
        'key', t.id,
        'team_id', t.id,
        'name', t.name,
        'is_me', t.id = v_m.team_id,
        'lat', case when t.id = v_m.team_id then p.lat else (f.fz)[1] end,
        'lng', case when t.id = v_m.team_id then p.lng else (f.fz)[2] end,
        'accuracy', p.accuracy,
        'updated_at', p.updated_at))
      from (
        select distinct on (mp.team_id) mp.team_id, mp.lat, mp.lng, mp.accuracy, mp.updated_at
        from member_positions mp
        where mp.event_id = v_m.event_id and mp.updated_at > now() - interval '30 minutes'
        order by mp.team_id, mp.updated_at desc
      ) p
      join teams t on t.id = p.team_id
      cross join lateral (select fuzz_position(t.id, p.lat, p.lng) as fz) f
    ), '[]'::jsonb));
end $$;

-- Volunteers see exact positions of every team.
create or replace function volunteer_map(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v volunteers; v_event uuid := active_event_id();
begin
  v := volunteer_ctx(p_token);
  perform map_ping();
  return jsonb_build_object(
    'server_time', now(),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object(
        'key', t.id, 'team_id', t.id, 'name', t.name, 'is_me', false,
        'lat', p.lat, 'lng', p.lng, 'accuracy', p.accuracy, 'updated_at', p.updated_at))
      from (
        select distinct on (mp.team_id) mp.team_id, mp.lat, mp.lng, mp.accuracy, mp.updated_at
        from member_positions mp
        where mp.event_id = v_event and mp.updated_at > now() - interval '30 minutes'
        order by mp.team_id, mp.updated_at desc
      ) p
      join teams t on t.id = p.team_id), '[]'::jsonb));
end $$;

-- Admins see every member's exact position.
create or replace function admin_map(p_event uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  perform map_ping();
  return jsonb_build_object(
    'server_time', now(),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object(
        'key', mp.member_id, 'team_id', t.id, 'name', t.name || ' · ' || m.name, 'is_me', false,
        'frozen', t.frozen, 'lat', mp.lat, 'lng', mp.lng, 'accuracy', mp.accuracy,
        'updated_at', mp.updated_at))
      from member_positions mp
      join members m on m.id = mp.member_id
      join teams t on t.id = mp.team_id
      where mp.event_id = p_event and mp.updated_at > now() - interval '30 minutes'), '[]'::jsonb));
end $$;

revoke execute on function map_ping(), fuzz_position(uuid, double precision, double precision)
  from public, anon, authenticated;

-- reset also clears map positions
create or replace function admin_reset_event(p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  delete from position_reports    where event_id = p_event;
  delete from member_positions    where event_id = p_event;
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
