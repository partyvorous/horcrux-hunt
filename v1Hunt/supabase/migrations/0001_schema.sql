-- The Horcrux Hunt — core schema
-- Run the migrations in order (0001 → 0005) in the Supabase SQL editor.
--
-- Access model
--   * anon (players / volunteers): no direct table access at all. Everything goes through
--     SECURITY DEFINER RPCs that validate a session token.
--   * authenticated (admins / control room): full access via RLS. Disable public sign-ups in
--     Supabase Auth and create admin users manually.
--   * Realtime: row-less broadcasts only (see broadcast_change). Clients refetch on ping,
--     so no row data ever leaks over the socket.

-- ---------------------------------------------------------------------------------------------
-- Events (one per day / tournament)
-- ---------------------------------------------------------------------------------------------
create table events (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  is_active   boolean not null default false,
  settings    jsonb not null default jsonb_build_object(
    'initial_points', 500,
    'hint_costs', jsonb_build_array(10, 20, 30, 50),
    'skip_penalty', 40,
    'standing_max_uses', 2,
    'standing_cluster_position', 1,
    'snatch_total', 100,
    'snatch_max_per_team', 50
  ),
  created_at  timestamptz not null default now()
);
create unique index events_one_active on events (is_active) where is_active;

-- ---------------------------------------------------------------------------------------------
-- Hunt content: clusters → locations → hints. Cloneable between events.
-- ---------------------------------------------------------------------------------------------
create table clusters (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references events (id) on delete cascade,
  name       text not null,
  position   int  not null default 1,
  is_active  boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index clusters_one_active on clusters (event_id) where is_active;

create table locations (
  id                 uuid primary key default gen_random_uuid(),
  event_id           uuid not null references events (id) on delete cascade,
  cluster_id         uuid not null references clusters (id) on delete cascade,
  name               text not null,                 -- internal / volunteer-facing, never sent to players
  position           int  not null default 1,       -- order inside the cluster
  clue               text not null default '',
  map_url            text not null default '',      -- Google Maps link for the volunteer
  is_locked          boolean not null default false,
  allow_power_unlock boolean not null default true, -- Early Unlock power may open it
  allow_skip_unlock  boolean not null default true, -- team may skip earlier locations to open it
  overloaded         boolean not null default false,
  created_at         timestamptz not null default now()
);
create index locations_cluster on locations (cluster_id, position);

create table location_secrets (
  location_id      uuid primary key references locations (id) on delete cascade,
  password         text not null default '',
  mission_title    text not null default '',
  mission_details  text not null default '',
  expected_minutes int  not null default 10,
  max_points       int  not null default 100
);

create table hints (
  id          uuid primary key default gen_random_uuid(),
  location_id uuid not null references locations (id) on delete cascade,
  number      int  not null,
  kind        text not null check (kind in ('location', 'image')),
  url         text not null,
  unique (location_id, number)
);

-- ---------------------------------------------------------------------------------------------
-- Teams, players, volunteers
-- ---------------------------------------------------------------------------------------------
create table teams (
  id             uuid primary key default gen_random_uuid(),
  event_id       uuid not null references events (id) on delete cascade,
  name           text not null,
  password       text not null default '',
  founder_name   text not null default '',
  founder_phone  text not null default '',
  whatsapp_url   text not null default '',
  frozen         boolean not null default false,
  standing_used  int not null default 0,
  created_at     timestamptz not null default now(),
  unique (event_id, name)
);

create table members (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references events (id) on delete cascade,
  team_id    uuid not null references teams (id) on delete cascade,
  name       text not null,
  phone      text not null,
  token      uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now(),
  unique (event_id, phone)
);

-- Volunteers are global (re-used on day 2). One volunteer stands at one location at a time.
create table volunteers (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  phone       text not null unique,
  token       uuid not null unique default gen_random_uuid(),
  location_id uuid references locations (id) on delete set null,
  created_at  timestamptz not null default now()
);
create unique index volunteers_one_per_location on volunteers (location_id) where location_id is not null;

-- ---------------------------------------------------------------------------------------------
-- Powers
-- ---------------------------------------------------------------------------------------------
create table powers (
  id            uuid primary key default gen_random_uuid(),
  event_id      uuid not null references events (id) on delete cascade,
  key           text not null check (key in ('early_unlock', 'free_hint', 'snatch')),
  name          text not null,
  description   text not null default '',
  default_price int  not null default 0,
  default_uses  int  not null default 1,
  unique (event_id, key)
);

create table team_powers (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references events (id) on delete cascade,
  team_id    uuid not null references teams (id) on delete cascade,
  power_id   uuid not null references powers (id) on delete cascade,
  price      int not null default 0,
  uses_total int not null default 1,
  uses_left  int not null default 1,
  created_at timestamptz not null default now(),
  unique (team_id, power_id)
);

-- ---------------------------------------------------------------------------------------------
-- Runtime state
-- ---------------------------------------------------------------------------------------------
-- Points = events.settings.initial_points + sum(ledger.delta)
create table ledger (
  id         bigserial primary key,
  event_id   uuid not null references events (id) on delete cascade,
  team_id    uuid not null references teams (id) on delete cascade,
  delta      int  not null,
  kind       text not null,   -- power_purchase | hint | skip | award | admin | snatch_gain | snatch_loss ...
  reason     text not null default '',
  created_by text not null default 'system',
  created_at timestamptz not null default now()
);
create index ledger_team on ledger (team_id);

-- Per team + location state machine:
--   (no row) → unlocked → heading → reached(=in queue) → serving → completed
--                                                      ↘ skipped (never attempted again)
create table team_location_state (
  id             uuid primary key default gen_random_uuid(),
  event_id       uuid not null references events (id) on delete cascade,
  team_id        uuid not null references teams (id) on delete cascade,
  location_id    uuid not null references locations (id) on delete cascade,
  status         text not null check (status in ('unlocked', 'heading', 'reached', 'serving', 'completed', 'skipped')),
  unlocked_by    text check (unlocked_by in ('power', 'skip')),
  queue_pos      double precision,
  heading_at     timestamptz,
  reached_at     timestamptz,
  serving_at     timestamptz,
  completed_at   timestamptz,
  points_awarded int,
  help_requested boolean not null default false,
  updated_at     timestamptz not null default now(),
  unique (team_id, location_id)
);
-- A team can only be attempting one location at any time.
create unique index one_active_attempt on team_location_state (team_id)
  where status in ('heading', 'reached', 'serving');
create index tls_location on team_location_state (location_id, status);

create table team_hints (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references events (id) on delete cascade,
  team_id      uuid not null references teams (id) on delete cascade,
  hint_id      uuid not null references hints (id) on delete cascade,
  used_power   boolean not null default false,
  points_spent int not null default 0,
  revealed_by  uuid references members (id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (team_id, hint_id)
);

create table notifications (
  id          bigserial primary key,
  event_id    uuid not null references events (id) on delete cascade,
  audience    text not null check (audience in ('team', 'location', 'admin')),
  team_id     uuid references teams (id) on delete cascade,
  location_id uuid references locations (id) on delete cascade,
  mood        text not null default 'info' check (mood in ('info', 'happy', 'warning')),
  kind        text not null default 'general',
  title       text not null,
  body        text not null default '',
  data        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index notifications_team on notifications (team_id, id desc);
create index notifications_location on notifications (location_id, id desc);
create index notifications_admin on notifications (event_id, audience, id desc);

create table snatches (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references events (id) on delete cascade,
  team_id     uuid not null references teams (id) on delete cascade,
  status      text not null default 'pending' check (status in ('pending', 'done')),
  allocations jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------------------------
-- Views
-- ---------------------------------------------------------------------------------------------
create view team_standings with (security_invoker = true) as
select
  t.id as team_id,
  t.event_id,
  t.name,
  t.frozen,
  (coalesce((e.settings ->> 'initial_points')::int, 0)
    + coalesce((select sum(l.delta) from ledger l where l.team_id = t.id), 0))::int as points
from teams t
join events e on e.id = t.event_id;

-- ---------------------------------------------------------------------------------------------
-- Row level security: only signed-in admins touch tables directly.
-- ---------------------------------------------------------------------------------------------
do $$
declare r record;
begin
  for r in
    select unnest(array[
      'events', 'clusters', 'locations', 'location_secrets', 'hints', 'teams', 'members',
      'volunteers', 'powers', 'team_powers', 'ledger', 'team_location_state', 'team_hints',
      'notifications', 'snatches'
    ]) as t
  loop
    execute format('alter table %I enable row level security', r.t);
    execute format(
      'create policy admin_all on %I for all to authenticated using (true) with check (true)', r.t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------------------------
-- Realtime pings. Payload is always empty; clients refetch through their RPC.
--   team:<id>  → one team's runtime data changed
--   global     → hunt-wide config changed (active cluster, locations, overload ...)
--   ops        → anything changed (volunteers + control room)
-- Requires "Allow public access" under Realtime settings (default on for new projects).
-- ---------------------------------------------------------------------------------------------
create or replace function broadcast_change() returns trigger
language plpgsql security definer set search_path = public, realtime as $$
declare
  j jsonb;
  tid text;
begin
  begin
    j := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
    tid := case when tg_table_name = 'teams' then j ->> 'id' else j ->> 'team_id' end;
    if tg_argv[0] = 'team' and tid is not null then
      perform realtime.send('{}'::jsonb, 'changed', 'team:' || tid, false);
    elsif tg_argv[0] = 'global' then
      perform realtime.send('{}'::jsonb, 'changed', 'global', false);
    end if;
    perform realtime.send('{}'::jsonb, 'changed', 'ops', false);
  exception when others then
    null; -- a failed ping must never block a write
  end;
  return null;
end $$;

create trigger bc_ledger     after insert or update or delete on ledger              for each row execute function broadcast_change('team');
create trigger bc_state      after insert or update or delete on team_location_state for each row execute function broadcast_change('team');
create trigger bc_hints      after insert or update or delete on team_hints          for each row execute function broadcast_change('team');
create trigger bc_tpowers    after insert or update or delete on team_powers         for each row execute function broadcast_change('team');
create trigger bc_teams      after insert or update or delete on teams               for each row execute function broadcast_change('team');
create trigger bc_notif      after insert or update or delete on notifications       for each row execute function broadcast_change('team');
create trigger bc_clusters   after insert or update or delete on clusters            for each row execute function broadcast_change('global');
create trigger bc_locations  after insert or update or delete on locations           for each row execute function broadcast_change('global');
create trigger bc_events     after insert or update or delete on events              for each row execute function broadcast_change('global');
create trigger bc_volunteers after insert or update or delete on volunteers          for each row execute function broadcast_change('ops');

-- New events get the three standard powers (admins edit price/uses afterwards).
create or replace function seed_event_powers() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into powers (event_id, key, name, description, default_price, default_uses) values
    (new.id, 'early_unlock', 'Early Unlock',
      'Break the seal on one locked clue ahead of schedule.', 100, 1),
    (new.id, 'free_hint', 'Free Hints',
      'Reveal Hint 1 or Hint 2 without losing points. Shared by the whole team.', 80, 3),
    (new.id, 'snatch', 'Snatch Points',
      'Seize points from rival teams, up to the per-team limit.', 150, 1);
  return new;
end $$;

create trigger events_seed_powers after insert on events for each row execute function seed_event_powers();
