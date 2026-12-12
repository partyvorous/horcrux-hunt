-- Control-room RPCs. Every function checks assert_admin() (a signed-in Supabase Auth user).

create or replace function admin_set_active_event(p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  update events set is_active = false where is_active and id is distinct from p_event;
  if p_event is not null then
    update events set is_active = true where id = p_event;
  end if;
  -- Volunteers re-pick their location whenever the live hunt changes.
  update volunteers set location_id = null where location_id is not null;
end $$;

-- Exactly one cluster is live per event. Passing null takes the event offline (no live cluster).
create or replace function admin_set_active_cluster(p_event uuid, p_cluster uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_name text; r record;
begin
  perform assert_admin();
  update clusters set is_active = false where event_id = p_event and is_active;
  if p_cluster is not null then
    update clusters set is_active = true where id = p_cluster and event_id = p_event
    returning name into v_name;
    if v_name is null then
      raise exception 'Cluster not found in this event';
    end if;
    for r in select id from teams where event_id = p_event loop
      perform push_notification(p_event, 'team', r.id, null, 'info', 'cluster_live',
        'A new cluster is live', v_name || ' has been opened. The clues are now available.');
    end loop;
  end if;
  update volunteers set location_id = null
   where location_id in (select id from locations where event_id = p_event);
end $$;

create or replace function admin_adjust_points(p_teams uuid[], p_delta int, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_team uuid; v_event uuid;
begin
  perform assert_admin();
  if p_delta is null or p_delta = 0 then
    raise exception 'Enter a non-zero number of points';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'A reason is required, the team will see it';
  end if;
  foreach v_team in array coalesce(p_teams, '{}'::uuid[]) loop
    select event_id into v_event from teams where id = v_team;
    if v_event is null then continue; end if;
    perform add_points(v_team, p_delta, 'admin', trim(p_reason), 'control room');
    if p_delta > 0 then
      perform push_notification(v_event, 'team', v_team, null, 'happy', 'points_added',
        'Congratulations!', '+' || p_delta || ' points: ' || trim(p_reason));
    else
      perform push_notification(v_event, 'team', v_team, null, 'warning', 'points_deducted',
        'Points deducted', p_delta || ' points: ' || trim(p_reason));
    end if;
  end loop;
end $$;

create or replace function admin_set_frozen(p_team uuid, p_frozen boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_event uuid;
begin
  perform assert_admin();
  update teams set frozen = p_frozen where id = p_team returning event_id into v_event;
  if v_event is null then raise exception 'Team not found'; end if;
  if p_frozen then
    perform push_notification(v_event, 'team', p_team, null, 'warning', 'frozen',
      'Your team is frozen', 'Your team cannot move until the freeze is disabled.');
  else
    perform push_notification(v_event, 'team', p_team, null, 'info', 'unfrozen',
      'Freeze lifted', 'Your team may move again.');
  end if;
end $$;

create or replace function admin_mark_reached(p_team uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_event uuid;
begin
  perform assert_admin();
  perform mark_team_reached(p_team, 'the control room');
  select event_id into v_event from teams where id = p_team;
  perform push_notification(v_event, 'team', p_team, null, 'happy', 'reached_confirmed',
    'Arrival confirmed', 'The control room has marked your team as reached. You are in the queue.');
end $$;

create or replace function admin_reorder_queue(p_location uuid, p_state_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  update team_location_state s
     set queue_pos = o.ord, updated_at = now()
    from unnest(p_state_ids) with ordinality as o(id, ord)
   where s.id = o.id and s.location_id = p_location and s.status = 'reached';
end $$;

-- Pull a team out of its current attempt (undo a stuck state).
create or replace function admin_release_state(p_state uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_st team_location_state;
begin
  perform assert_admin();
  select * into v_st from team_location_state where id = p_state;
  if not found then raise exception 'State not found'; end if;
  perform release_attempt(p_state, 'was removed from the location by the control room.');
  perform push_notification(v_st.event_id, 'team', v_st.team_id, null, 'warning', 'released',
    'Removed from queue', 'The control room has removed your team from its current location.');
end $$;

create or replace function admin_set_team_power(p_team uuid, p_power uuid, p_price int, p_uses int) returns void
language plpgsql security definer set search_path = public as $$
declare v_team teams; v_pow powers; v_old team_powers;
begin
  perform assert_admin();
  if p_price is null or p_price < 0 or p_uses is null or p_uses < 1 then
    raise exception 'Price must be 0 or more and uses at least 1';
  end if;
  select * into v_team from teams where id = p_team;
  select * into v_pow from powers where id = p_power;
  if v_team.id is null or v_pow.id is null or v_team.event_id <> v_pow.event_id then
    raise exception 'Team and power must belong to the same event';
  end if;
  select * into v_old from team_powers where team_id = p_team and power_id = p_power;
  if found then
    update team_powers
       set price = p_price, uses_total = p_uses,
           uses_left = greatest(p_uses - (v_old.uses_total - v_old.uses_left), 0)
     where id = v_old.id;
    if v_old.price <> p_price then
      perform add_points(p_team, v_old.price - p_price, 'power_purchase',
        'Price adjusted: ' || v_pow.name, 'control room');
    end if;
  else
    insert into team_powers (event_id, team_id, power_id, price, uses_total, uses_left)
    values (v_team.event_id, p_team, p_power, p_price, p_uses, p_uses);
    perform add_points(p_team, -p_price, 'power_purchase', 'Bought ' || v_pow.name, 'control room');
  end if;
end $$;

create or replace function admin_remove_team_power(p_team uuid, p_power uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_old team_powers; v_name text;
begin
  perform assert_admin();
  select * into v_old from team_powers where team_id = p_team and power_id = p_power;
  if not found then return; end if;
  select name into v_name from powers where id = p_power;
  if v_old.price > 0 then
    perform add_points(p_team, v_old.price, 'power_refund', 'Refund: ' || v_name, 'control room');
  end if;
  delete from team_powers where id = v_old.id;
end $$;

-- p_teams empty or null → every team in the event.
create or replace function admin_notify(p_event uuid, p_teams uuid[], p_mood text, p_title text, p_body text)
returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  perform assert_admin();
  if length(trim(coalesce(p_title, ''))) = 0 then raise exception 'A title is required'; end if;
  for r in
    select id from teams
    where event_id = p_event and (coalesce(cardinality(p_teams), 0) = 0 or id = any (p_teams))
  loop
    perform push_notification(p_event, 'team', r.id, null,
      case when p_mood in ('info', 'happy', 'warning') then p_mood else 'info' end,
      'broadcast', trim(p_title), coalesce(p_body, ''));
  end loop;
end $$;

create or replace function admin_clear_volunteer(p_volunteer uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  update volunteers set location_id = null where id = p_volunteer;
end $$;

-- ---------------------------------------------------------------------------------------------
-- Day 2 support: clone the hunt content, wipe runtime data
-- ---------------------------------------------------------------------------------------------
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
                             is_locked, allow_power_unlock, allow_skip_unlock)
      values (v_new, v_cl, l.name, l.position, l.clue, l.map_url,
              l.is_locked, l.allow_power_unlock, l.allow_skip_unlock)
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

-- Clears everything that happened during play (points, progress, queues, hints, powers bought,
-- notifications, freezes) and keeps teams, content and settings. Used for dry runs and resets.
create or replace function admin_reset_event(p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  delete from snatches            where event_id = p_event;
  delete from notifications       where event_id = p_event;
  delete from team_hints          where event_id = p_event;
  delete from team_location_state where event_id = p_event;
  delete from team_powers         where event_id = p_event;
  delete from ledger              where event_id = p_event;
  update teams     set frozen = false, standing_used = 0 where event_id = p_event;
  update locations set overloaded = false                where event_id = p_event;
  update clusters  set is_active = false                 where event_id = p_event;
  update volunteers set location_id = null
   where location_id in (select id from locations where event_id = p_event);
end $$;
