-- Death Eaters.
--
-- Each team has one Death Eater (a planted player). The control room lists the Death Eater tasks and
-- ties each to a location. When a volunteer completes a stage for a team at a location that has
-- Death Eater tasks, they must answer "Did the Death Eater sabotage?". Yes records every task at that
-- location as done by that team's Death Eater, and the control room is told. No records nothing.
-- Teams without a Death Eater entered still get their sabotages recorded, against the team.

create table death_eaters (
  id       uuid primary key default gen_random_uuid(),
  event_id uuid not null references events (id) on delete cascade,
  team_id  uuid not null unique references teams (id) on delete cascade,
  name     text not null check (length(trim(name)) > 0)
);

create table death_eater_tasks (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references events (id) on delete cascade,
  title       text not null check (length(trim(title)) > 0),
  description text not null default '',
  location_id uuid references locations (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index death_eater_tasks_location on death_eater_tasks (location_id);

create table death_eater_sabotages (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references events (id) on delete cascade,
  team_id     uuid not null references teams (id) on delete cascade,
  task_id     uuid not null references death_eater_tasks (id) on delete cascade,
  location_id uuid references locations (id) on delete set null,
  marked_by   text,
  created_at  timestamptz not null default now(),
  unique (team_id, task_id)
);
create index death_eater_sabotages_event on death_eater_sabotages (event_id, created_at);

alter table death_eaters          enable row level security;
alter table death_eater_tasks     enable row level security;
alter table death_eater_sabotages enable row level security;
create policy admin_all on death_eaters          for all to authenticated using (true) with check (true);
create policy admin_all on death_eater_tasks     for all to authenticated using (true) with check (true);
create policy admin_all on death_eater_sabotages for all to authenticated using (true) with check (true);
grant select, insert, update, delete on death_eaters, death_eater_tasks, death_eater_sabotages to authenticated;

create trigger bc_death_eaters  after insert or update or delete on death_eaters          for each row execute function broadcast_change('ops');
create trigger bc_de_tasks      after insert or update or delete on death_eater_tasks     for each row execute function broadcast_change('ops');
create trigger bc_de_sabotages  after insert or update or delete on death_eater_sabotages for each row execute function broadcast_change('ops');

-- volunteers: the location's Death Eater tasks, and each team's Death Eater, come with the state
create or replace function volunteer_state(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v volunteers; v_loc locations; v_sec location_secrets; v_cl clusters;
begin
  v := volunteer_ctx(p_token);
  perform tick_freezes();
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
      'expected_minutes', v_sec.expected_minutes, 'max_points', v_sec.max_points,
      'death_eater_tasks', coalesce((
        select jsonb_agg(jsonb_build_object('id', d.id, 'title', d.title, 'description', d.description)
                         order by d.created_at, d.title)
        from death_eater_tasks d where d.location_id = v_loc.id), '[]'::jsonb)),
    'teams', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'state_id', s.id, 'team_id', t.id, 'name', t.name, 'status', s.status,
          'queue_pos', s.queue_pos, 'heading_at', s.heading_at, 'reached_at', s.reached_at,
          'serving_at', s.serving_at, 'help_requested', s.help_requested, 'frozen', t.frozen,
          'freeze_until', t.freeze_until, 'priority', s.priority,
          'death_eater', (select de.name from death_eaters de where de.team_id = t.id))
        order by case when s.status = 'serving' then 0
                      when s.status = 'reached' and not t.frozen then 1
                      when s.status = 'reached' then 2
                      else 3 end,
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

-- the old three-argument version would make calls ambiguous
drop function if exists volunteer_complete(uuid, uuid, int);

create or replace function volunteer_complete(p_token uuid, p_team uuid, p_points int, p_sabotage boolean default null)
returns void
language plpgsql security definer set search_path = public as $$
declare v volunteers; v_loc locations; v_st team_location_state; v_rn int; v_name text; v_tasks int; v_de text;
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
  -- where the Death Eaters have a task, the volunteer must say whether this team was sabotaged
  select count(*) into v_tasks from death_eater_tasks where location_id = v_loc.id;
  if v_tasks > 0 and p_sabotage is null then
    raise exception 'Say whether the Death Eater sabotaged this team';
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
  if v_tasks > 0 and p_sabotage then
    insert into death_eater_sabotages (event_id, team_id, task_id, location_id, marked_by)
    select v_loc.event_id, p_team, d.id, v_loc.id, v.name
    from death_eater_tasks d where d.location_id = v_loc.id
    on conflict (team_id, task_id) do nothing;
    select name into v_de from death_eaters where team_id = p_team;
    perform push_notification(v_loc.event_id, 'admin', p_team, v_loc.id, 'warning', 'sabotage',
      'Death Eater sabotage',
      coalesce(v_de, 'The Death Eater of ' || v_name) || ' sabotaged ' || v_name || ' at ' || v_loc.name || '.');
  end if;
  perform push_notification(v_loc.event_id, 'team', p_team, null, 'happy', 'completed',
    'Stage completed',
    'Well played. ' || p_points || ' points have been awarded to ' || v_name || '.');
  perform activate_pending_freeze(p_team);
end $$;

grant execute on function volunteer_complete(uuid, uuid, int, boolean) to anon, authenticated;

-- reset also clears the sabotages; cloning an event carries the tasks and their locations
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
  update locations set overloaded = false                where event_id = p_event;
  update clusters  set is_active = false                 where event_id = p_event;
  update volunteers set location_id = null
   where location_id in (select id from locations where event_id = p_event);
end $$;

grant execute on function admin_reset_event(uuid) to authenticated;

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

      insert into hints (location_id, number, kind, url, body)
      select v_loc, number, kind, url, body from hints where location_id = l.id;

      insert into death_eater_tasks (event_id, title, description, location_id)
      select v_new, title, description, v_loc from death_eater_tasks where location_id = l.id;
    end loop;
  end loop;

  -- tasks not yet tied to a location come along too
  insert into death_eater_tasks (event_id, title, description)
  select v_new, title, description from death_eater_tasks where event_id = p_src and location_id is null;
  return v_new;
end $$;

grant execute on function admin_clone_event(uuid, text) to authenticated;
