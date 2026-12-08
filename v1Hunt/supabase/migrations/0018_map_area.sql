-- The hunt area on the Marauder's Map.
--
-- Admins pick the part of Bengaluru the map opens on and stays within (events.settings.map_area =
-- {south, west, north, east}). With no area set, the map shows the whole city. The three map
-- snapshots now carry the area so every viewer's map follows the control room's choice.

create or replace function player_map(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_m members;
begin
  v_m := member_ctx(p_token);
  perform tick_freezes();
  perform map_ping();
  return jsonb_build_object(
    'server_time', now(),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object(
        'key', t.id,
        'team_id', t.id,
        'name', t.name,
        'is_me', t.id = v_m.team_id,
        'tracked', tr.id is not null,
        'frozen', coalesce(tr.status = 'active', false),
        'lat', case when t.id = v_m.team_id or tr.id is not null then p.lat else (f.fz)[1] end,
        'lng', case when t.id = v_m.team_id or tr.id is not null then p.lng else (f.fz)[2] end,
        'accuracy', p.accuracy,
        'updated_at', p.updated_at))
      from (
        select distinct on (mp.team_id) mp.team_id, mp.lat, mp.lng, mp.accuracy, mp.updated_at
        from member_positions mp
        where mp.event_id = v_m.event_id and mp.updated_at > now() - interval '30 minutes'
        order by mp.team_id, mp.updated_at desc
      ) p
      join teams t on t.id = p.team_id
      left join power_freezes tr
        on tr.target_team_id = t.id and tr.by_team_id = v_m.team_id and tr.status in ('pending', 'active')
      cross join lateral (select fuzz_position(t.id, p.lat, p.lng) as fz) f
    ), '[]'::jsonb),
    'area', (select settings -> 'map_area' from events where id = v_m.event_id)
  );
end $$;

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
      join teams t on t.id = p.team_id), '[]'::jsonb),
    'area', (select settings -> 'map_area' from events where id = v_event)
  );
end $$;

create or replace function admin_map(p_event uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  perform tick_freezes();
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
      where mp.event_id = p_event and mp.updated_at > now() - interval '30 minutes'), '[]'::jsonb),
    'area', (select settings -> 'map_area' from events where id = p_event)
  );
end $$;
