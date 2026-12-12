-- A passive "wait time" power, and powers the control room creates itself.
--
--   * wait_times ("Sight of the Hourglass") is a built-in power that acts on its own: a team that
--     holds it sees the wait at every location, always. There is no button, and it is never used up.
--     The estimate itself is computed inside player_state (0030).
--   * Custom powers: the control room can add its own powers (title, description, stone colour and
--     price). They have no effect inside the app, like the listed-only powers: teams see them in
--     their Powers list, the control room honours them in person and ticks them off with "Mark used".
--     Their key is generated (custom_xxxxxxxx), so the old fixed list of keys is replaced by a
--     format check.
--   * powers.in_auction chooses which powers the Auction tab runs through. Every existing power
--     starts as "in the auction", so nothing changes until the control room changes it.

-- ---------------------------------------------------------------------------------------------
-- Schema
-- ---------------------------------------------------------------------------------------------
alter table powers drop constraint if exists powers_key_check;
alter table powers add constraint powers_key_check check (key ~ '^[a-z][a-z0-9_]{1,39}$');

alter table powers
  add column color      text,
  add column is_custom  boolean not null default false,
  add column in_auction boolean not null default true,
  add constraint powers_color_check check (color is null or color ~ '^#[0-9a-fA-F]{6}$'),
  add constraint powers_custom_color_check check (not is_custom or color is not null);

-- every power must have a title and a sensible price (only new writes are checked)
alter table powers add constraint powers_name_check  check (length(trim(name)) > 0) not valid;
alter table powers add constraint powers_price_check check (default_price >= 0 and default_uses >= 1) not valid;

-- other control-room screens refresh when powers change
create trigger bc_powers after insert or update or delete on powers
  for each row execute function broadcast_change('ops');

-- ---------------------------------------------------------------------------------------------
-- The built-in power, for every event that exists now and every event created later
-- ---------------------------------------------------------------------------------------------
insert into powers (event_id, key, name, description, default_price, default_uses)
select e.id, 'wait_times', 'Sight of the Hourglass',
  'See how long the wait is at every location, at all times. Nothing to press: it simply shows on each clue.', 100, 1
from events e
where not exists (select 1 from powers p where p.event_id = e.id and p.key = 'wait_times');

create or replace function seed_event_powers() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into powers (event_id, key, name, description, default_price, default_uses) values
    (new.id, 'early_unlock', 'Early Unlock',
      'Break the seal on one locked clue ahead of schedule.', 100, 1),
    (new.id, 'free_hint', 'Free Hints',
      'Reveal Hint 1 or Hint 2 without losing points. Shared by the whole team.', 80, 3),
    (new.id, 'snatch', 'Snatch Points',
      'Seize points from rival teams, up to the per-team limit.', 150, 1),
    (new.id, 'freeze', 'Freeze a Team',
      'Freeze a rival team for 10 minutes. Track them on the Marauder''s Map while it lasts.', 120, 1),
    (new.id, 'skip_queue', 'Skip the Queue',
      'Jump to the front of a challenge queue. You are served right after the team currently being served. One use.', 100, 1),
    (new.id, 'death_eaters', 'Reveal 2 Death Eaters Tasks',
      'Ask the organisers to reveal two Death Eaters tasks. Honoured in person by the control room.', 100, 1),
    (new.id, 'head_start', 'Early Head Start',
      'Start 10 minutes ahead of the other teams. Honoured in person by the control room.', 100, 1),
    (new.id, 'wait_times', 'Sight of the Hourglass',
      'See how long the wait is at every location, at all times. Nothing to press: it simply shows on each clue.', 100, 1);
  return new;
end $$;

-- ---------------------------------------------------------------------------------------------
-- Control room: create and delete custom powers (editing is a plain table update, checked above)
-- ---------------------------------------------------------------------------------------------
create or replace function admin_create_power(
  p_event uuid, p_name text, p_description text, p_color text, p_price int, p_uses int default 1
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_name text := trim(coalesce(p_name, '')); v_key text; v_id uuid;
begin
  perform assert_admin();
  if not exists (select 1 from events where id = p_event) then
    raise exception 'Event not found';
  end if;
  if length(v_name) = 0 or length(v_name) > 60 then
    raise exception 'Give the power a title of up to 60 characters';
  end if;
  if p_color is null or p_color !~ '^#[0-9a-fA-F]{6}$' then
    raise exception 'Choose a colour for the stone';
  end if;
  if p_price is null or p_price < 0 or p_price > 100000 then
    raise exception 'Enter a price of 0 points or more';
  end if;
  if p_uses is null or p_uses < 1 or p_uses > 99 then
    raise exception 'Uses must be between 1 and 99';
  end if;

  loop
    v_key := 'custom_' || substr(md5(random()::text || clock_timestamp()::text), 1, 8);
    exit when not exists (select 1 from powers where event_id = p_event and key = v_key);
  end loop;

  insert into powers (event_id, key, name, description, default_price, default_uses, color, is_custom, in_auction)
  values (p_event, v_key, v_name, trim(coalesce(p_description, '')), p_price, p_uses, lower(p_color), true, true)
  returning id into v_id;
  return v_id;
end $$;

-- A power a team holds is never deleted behind its back: remove (and refund) it from the teams first.
create or replace function admin_delete_power(p_power uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_p powers;
begin
  perform assert_admin();
  select * into v_p from powers where id = p_power;
  if not found then
    raise exception 'That power no longer exists';
  end if;
  if not v_p.is_custom then
    raise exception 'Only powers you created can be deleted. Switch the others off for the auction instead.';
  end if;
  if exists (select 1 from team_powers where power_id = p_power) then
    raise exception 'A team holds this power. Use Remove & refund on every team that holds it, then delete it.';
  end if;
  if exists (select 1 from power_auctions
             where event_id = v_p.event_id and status = 'running' and p_power = any (power_ids)) then
    raise exception 'This power is in the running auction. End the auction first.';
  end if;
  delete from powers where id = p_power;
end $$;

-- "Mark used" also ticks off the control room's own powers (was 0010: the two listed-only powers)
create or replace function admin_redeem_power(p_team uuid, p_power uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_key text; v_custom boolean;
begin
  perform assert_admin();
  select key, is_custom into v_key, v_custom from powers where id = p_power;
  if v_key is null or not (v_key in ('death_eaters', 'head_start') or v_custom) then
    raise exception 'Only the listed-only powers are ticked off by hand';
  end if;
  update team_powers set uses_left = uses_left - 1
   where team_id = p_team and power_id = p_power and uses_left > 0;
  if not found then
    raise exception 'That team has no uses left of this power';
  end if;
end $$;

-- the auction runs only through powers flagged "in the auction" (was 0013: any power of the event)
create or replace function admin_auction_start(p_event uuid, p_power_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  if coalesce(cardinality(p_power_ids), 0) = 0 then
    raise exception 'Choose at least one power to auction';
  end if;
  if exists (
    select 1 from unnest(p_power_ids) as u(pid)
    where not exists (select 1 from powers p where p.id = u.pid and p.event_id = p_event)
  ) then
    raise exception 'Unknown power in the auction order';
  end if;
  if exists (
    select 1 from unnest(p_power_ids) as u(pid)
    where exists (select 1 from powers p where p.id = u.pid and not p.in_auction)
  ) then
    raise exception 'A power in the order is not marked "In the auction" on the Powers tab';
  end if;
  insert into power_auctions (event_id, status, power_ids, current_index)
  values (p_event, 'running', p_power_ids, 0)
  on conflict (event_id) do update
    set status = 'running', power_ids = excluded.power_ids, current_index = 0, updated_at = now();
end $$;

revoke execute on function
  admin_create_power(uuid, text, text, text, int, int), admin_delete_power(uuid), admin_redeem_power(uuid, uuid)
from public, anon;
grant execute on function
  admin_create_power(uuid, text, text, text, int, int), admin_delete_power(uuid), admin_redeem_power(uuid, uuid)
to authenticated;
