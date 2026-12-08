-- Volunteer-facing RPCs

create or replace function volunteer_ctx(p_token uuid) returns volunteers
language plpgsql stable security definer set search_path = public as $$
declare v volunteers;
begin
  select * into v from volunteers where token = p_token;
  if not found then
    raise exception 'Session expired. Please log in again.';
  end if;
  return v;
end $$;

-- Returns the location a volunteer is standing at, but only while it belongs to the live cluster.
create or replace function volunteer_live_location(p_vol volunteers) returns locations
language plpgsql stable security definer set search_path = public as $$
declare v_loc locations;
begin
  select l.* into v_loc
  from locations l
  join clusters c on c.id = l.cluster_id
  join events e on e.id = l.event_id
  where l.id = p_vol.location_id and c.is_active and e.is_active;
  if not found then
    raise exception 'Choose the location you are standing at';
  end if;
  return v_loc;
end $$;

create or replace function volunteer_login(p_name text, p_phone text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v volunteers;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
begin
  select * into v from volunteers where phone = v_phone;
  if not found or lower(trim(v.name)) <> lower(trim(coalesce(p_name, ''))) then
    raise exception 'No volunteer found with that name and number';
  end if;
  return jsonb_build_object('token', v.token, 'name', v.name);
end $$;

create or replace function volunteer_locations(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v volunteers; v_cl clusters;
begin
  v := volunteer_ctx(p_token);
  select c.* into v_cl
  from clusters c join events e on e.id = c.event_id
  where e.is_active and c.is_active;
  if not found then
    return jsonb_build_object('cluster', null, 'locations', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'cluster', jsonb_build_object('id', v_cl.id, 'name', v_cl.name),
    'locations', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', l.id, 'name', l.name,
          'taken', exists (select 1 from volunteers o where o.location_id = l.id and o.id <> v.id))
        order by l.position)
      from locations l where l.cluster_id = v_cl.id), '[]'::jsonb));
end $$;

create or replace function volunteer_set_location(p_token uuid, p_location uuid, p_password text)
returns void
language plpgsql security definer set search_path = public as $$
declare v volunteers; v_loc locations; v_sec location_secrets;
begin
  v := volunteer_ctx(p_token);
  select l.* into v_loc
  from locations l
  join clusters c on c.id = l.cluster_id
  join events e on e.id = l.event_id
  where l.id = p_location and c.is_active and e.is_active;
  if not found then
    raise exception 'That location is not part of the live cluster';
  end if;
  select * into v_sec from location_secrets where location_id = v_loc.id;
  if not found or trim(v_sec.password) = '' then
    raise exception 'No password has been set for this location yet';
  end if;
  if lower(trim(v_sec.password)) <> lower(trim(coalesce(p_password, ''))) then
    raise exception 'Incorrect location password';
  end if;
  if exists (select 1 from volunteers where location_id = v_loc.id and id <> v.id) then
    raise exception 'Another volunteer is already stationed at this location';
  end if;
  begin
    update volunteers set location_id = v_loc.id where id = v.id;
  exception when unique_violation then
    raise exception 'Another volunteer is already stationed at this location';
  end;
end $$;

create or replace function volunteer_clear_location(p_token uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v volunteers;
begin
  v := volunteer_ctx(p_token);
  update volunteers set location_id = null where id = v.id;
end $$;

create or replace function volunteer_state(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v volunteers; v_loc locations; v_sec location_secrets; v_cl clusters;
begin
  v := volunteer_ctx(p_token);
  begin
    v_loc := volunteer_live_location(v);
  exception when others then
    return jsonb_build_object(
      'volunteer', jsonb_build_object('id', v.id, 'name', v.name), 'location', null);
  end;
  select * into v_sec from location_secrets where location_id = v_loc.id;
  select * into v_cl from clusters where id = v_loc.cluster_id;

  return jsonb_build_object(
    'volunteer', jsonb_build_object('id', v.id, 'name', v.name),
    'location', jsonb_build_object(
      'id', v_loc.id, 'name', v_loc.name, 'map_url', v_loc.map_url,
      'overloaded', v_loc.overloaded, 'cluster_name', v_cl.name,
      'mission_title', v_sec.mission_title, 'mission_details', v_sec.mission_details,
      'expected_minutes', v_sec.expected_minutes, 'max_points', v_sec.max_points),
    'teams', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'state_id', s.id, 'team_id', t.id, 'name', t.name, 'status', s.status,
          'queue_pos', s.queue_pos, 'heading_at', s.heading_at, 'reached_at', s.reached_at,
          'serving_at', s.serving_at, 'help_requested', s.help_requested, 'frozen', t.frozen)
        order by case s.status when 'serving' then 0 when 'reached' then 1 else 2 end,
                 s.queue_pos, s.heading_at), '[]'::jsonb)
      from team_location_state s join teams t on t.id = s.team_id
      where s.location_id = v_loc.id and s.status in ('heading', 'reached', 'serving')),
    'completed', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'team_id', c.team_id, 'name', c.name, 'points', c.points_awarded, 'at', c.completed_at)
        order by c.completed_at desc), '[]'::jsonb)
      from (
        select s.team_id, t.name, s.points_awarded, s.completed_at
        from team_location_state s join teams t on t.id = s.team_id
        where s.location_id = v_loc.id and s.status = 'completed'
        order by s.completed_at desc limit 12
      ) c),
    'notifications', (
      select coalesce(jsonb_agg(n.j order by n.id desc), '[]'::jsonb)
      from (
        select id, jsonb_build_object(
          'id', id, 'mood', mood, 'kind', kind, 'title', title, 'body', body,
          'created_at', created_at, 'data', data) as j
        from notifications
        where audience = 'location' and location_id = v_loc.id
        order by id desc limit 40
      ) n)
  );
end $$;

create or replace function volunteer_overload(p_token uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v volunteers; v_loc locations; r record;
begin
  v := volunteer_ctx(p_token);
  v_loc := volunteer_live_location(v);
  update locations set overloaded = p_on where id = v_loc.id;
  for r in
    select s.team_id from team_location_state s
    where s.location_id = v_loc.id and s.status in ('heading', 'reached')
  loop
    if p_on then
      perform push_notification(v_loc.event_id, 'team', r.team_id, null, 'warning', 'overload',
        'Overload warning',
        'You are attempting this location, but the volunteer there is warning of an overload. '
        || 'Many teams are present and it will take a long time to complete this stage. '
        || 'This is only a warning. You may still attempt the stage.');
    else
      perform push_notification(v_loc.event_id, 'team', r.team_id, null, 'info', 'overload_cleared',
        'Overload cleared', 'The volunteer reports the location has quietened down.');
    end if;
  end loop;
end $$;

create or replace function volunteer_serve(p_token uuid, p_team uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v volunteers; v_loc locations; v_st team_location_state; v_pos double precision;
begin
  v := volunteer_ctx(p_token);
  v_loc := volunteer_live_location(v);
  select * into v_st from team_location_state
  where team_id = p_team and location_id = v_loc.id and status in ('heading', 'reached') for update;
  if not found then
    raise exception 'That team is not waiting at your location';
  end if;
  if (select frozen from teams where id = p_team) then
    raise exception 'That team is frozen by the control room';
  end if;
  v_pos := coalesce(v_st.queue_pos, 0);
  update team_location_state
     set status = 'serving', serving_at = now(), queue_pos = v_pos,
         reached_at = coalesce(reached_at, now()), help_requested = false, updated_at = now()
   where id = v_st.id;
  perform push_notification(v_loc.event_id, 'team', p_team, null, 'info', 'serving',
    'The volunteer is ready for you',
    'Your team is being served. Reveal your challenge to begin.');
end $$;

create or replace function volunteer_requeue(p_token uuid, p_team uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v volunteers; v_loc locations; v_st team_location_state; v_front double precision;
begin
  v := volunteer_ctx(p_token);
  v_loc := volunteer_live_location(v);
  select * into v_st from team_location_state
  where team_id = p_team and location_id = v_loc.id and status = 'serving' for update;
  if not found then
    raise exception 'That team is not being served';
  end if;
  select coalesce(min(queue_pos), 1) - 1 into v_front
  from team_location_state where location_id = v_loc.id and status = 'reached';
  update team_location_state
     set status = 'reached', queue_pos = v_front, serving_at = null, updated_at = now()
   where id = v_st.id;
end $$;

create or replace function volunteer_complete(p_token uuid, p_team uuid, p_points int) returns void
language plpgsql security definer set search_path = public as $$
declare v volunteers; v_loc locations; v_st team_location_state; v_rn int; v_name text;
begin
  v := volunteer_ctx(p_token);
  v_loc := volunteer_live_location(v);
  if p_points is null or p_points < 0 or p_points > 10000 then
    raise exception 'Enter points between 0 and 10000';
  end if;
  select * into v_st from team_location_state
  where team_id = p_team and location_id = v_loc.id and status = 'serving' for update;
  if not found then
    raise exception 'That team is not being served';
  end if;
  select count(*) into v_rn from locations z
   where z.cluster_id = v_loc.cluster_id and z.position <= v_loc.position;
  select name into v_name from teams where id = p_team;

  update team_location_state
     set status = 'completed', completed_at = now(), points_awarded = p_points,
         queue_pos = null, updated_at = now()
   where id = v_st.id;
  if p_points > 0 then
    perform add_points(p_team, p_points, 'award', 'Completed Clue ' || v_rn, v.name);
  end if;
  perform push_notification(v_loc.event_id, 'team', p_team, null, 'happy', 'completed',
    'Stage completed',
    'Well played. ' || p_points || ' points have been awarded to ' || v_name || '.');
end $$;

revoke execute on function
  volunteer_ctx(uuid), volunteer_live_location(volunteers)
from public, anon, authenticated;
