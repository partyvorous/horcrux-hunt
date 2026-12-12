-- Powers auction: the control room runs through the powers one at a time. The projector shows the
-- power on the block (name and description, then the teams), the admin picks the buying team and
-- price, and the sale reveal plays before the next power comes up.
--
-- One row per event holds the running order and the current lot. Selling goes through the same
-- admin_set_team_power as manual assignment, so points, the sales log and the projector reveal all
-- behave identically.

create table power_auctions (
  event_id      uuid primary key references events (id) on delete cascade,
  status        text not null default 'idle' check (status in ('idle', 'running', 'finished')),
  power_ids     uuid[] not null default '{}',
  current_index int not null default 0,  -- equals cardinality(power_ids) once finished
  updated_at    timestamptz not null default now()
);

alter table power_auctions enable row level security;
create policy admin_all on power_auctions for all to authenticated using (true) with check (true);
grant select, insert, update, delete on power_auctions to authenticated;
create trigger bc_auction after insert or update or delete on power_auctions
  for each row execute function broadcast_change('ops');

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
  insert into power_auctions (event_id, status, power_ids, current_index)
  values (p_event, 'running', p_power_ids, 0)
  on conflict (event_id) do update
    set status = 'running', power_ids = excluded.power_ids, current_index = 0, updated_at = now();
end $$;

-- Sells the power on the block. The auction stays on it (so the projector can show the sale) until
-- the control room presses Next; pass p_advance = true to move on in the same call.
create or replace function admin_auction_sell(p_event uuid, p_team uuid, p_price int, p_advance boolean default false)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare a power_auctions; v_power uuid; v_pow powers; v_team teams;
begin
  perform assert_admin();
  select * into a from power_auctions where event_id = p_event for update;
  if not found or a.status <> 'running' then
    raise exception 'No auction is running';
  end if;
  v_power := a.power_ids[a.current_index + 1];
  if v_power is null then
    raise exception 'There is no power on the block';
  end if;
  select * into v_pow from powers where id = v_power;
  select * into v_team from teams where id = p_team and event_id = p_event;
  if not found then
    raise exception 'Team not found';
  end if;
  if p_price is null or p_price < 0 then
    raise exception 'Enter a price of 0 or more';
  end if;
  if exists (select 1 from team_powers where team_id = p_team and power_id = v_power) then
    raise exception '% already owns %', v_team.name, v_pow.name;
  end if;

  perform admin_set_team_power(p_team, v_power, p_price, v_pow.default_uses);

  if p_advance then
    update power_auctions
       set current_index = current_index + 1,
           status = case when current_index + 1 >= cardinality(power_ids) then 'finished' else 'running' end,
           updated_at = now()
     where event_id = p_event;
  end if;
  return jsonb_build_object('power', v_pow.name, 'team', v_team.name, 'price', p_price);
end $$;

-- Moves the block forward (+1, passing on the current power) or back (-1).
create or replace function admin_auction_step(p_event uuid, p_delta int) returns void
language plpgsql security definer set search_path = public as $$
declare a power_auctions; v_idx int;
begin
  perform assert_admin();
  select * into a from power_auctions where event_id = p_event for update;
  if not found or a.status = 'idle' then
    raise exception 'No auction is running';
  end if;
  v_idx := least(greatest(a.current_index + p_delta, 0), cardinality(a.power_ids));
  update power_auctions
     set current_index = v_idx,
         status = case when v_idx >= cardinality(power_ids) then 'finished' else 'running' end,
         updated_at = now()
   where event_id = p_event;
end $$;

create or replace function admin_auction_end(p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  update power_auctions set status = 'idle', updated_at = now() where event_id = p_event;
end $$;

revoke execute on function
  admin_auction_start(uuid, uuid[]), admin_auction_sell(uuid, uuid, int, boolean),
  admin_auction_step(uuid, int), admin_auction_end(uuid)
from public, anon;
grant execute on function
  admin_auction_start(uuid, uuid[]), admin_auction_sell(uuid, uuid, int, boolean),
  admin_auction_step(uuid, int), admin_auction_end(uuid)
to authenticated;

-- reset also clears the auction
create or replace function admin_reset_event(p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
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
