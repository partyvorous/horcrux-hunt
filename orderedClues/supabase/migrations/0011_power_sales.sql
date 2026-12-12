-- Sales log behind the projector screen (/projector).
--
-- Every time the control room assigns a power to a team (admin_set_team_power creating a new
-- purchase) a row lands here. The projector listens, pops a "Sold to <team> for X points" reveal for
-- each new row, and lists everything sold. Price edits update the row without a new reveal, and
-- removing a power marks its sale as removed.

create table power_sales (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references events (id) on delete cascade,
  team_id    uuid not null references teams (id) on delete cascade,
  power_id   uuid not null references powers (id) on delete cascade,
  price      int not null,
  status     text not null default 'sold' check (status in ('sold', 'removed')),
  created_at timestamptz not null default now()
);
create index power_sales_event on power_sales (event_id, created_at);

alter table power_sales enable row level security;
create policy admin_all on power_sales for all to authenticated using (true) with check (true);
create trigger bc_sales after insert or update or delete on power_sales
  for each row execute function broadcast_change('team');

-- purchases made before this migration appear on the board (without replaying a reveal)
insert into power_sales (event_id, team_id, power_id, price, created_at)
select event_id, team_id, power_id, price, created_at from team_powers;

-- ---------------------------------------------------------------------------------------------
-- Superseded functions (earlier versions in 0004, 0007 and 0009)
-- ---------------------------------------------------------------------------------------------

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
  if v_pow.key = 'skip_queue' then
    p_uses := 1; -- by design the power can only be used once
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
      update power_sales set price = p_price
       where id = (select id from power_sales
                   where team_id = p_team and power_id = p_power and status = 'sold'
                   order by created_at desc limit 1);
    end if;
  else
    insert into team_powers (event_id, team_id, power_id, price, uses_total, uses_left)
    values (v_team.event_id, p_team, p_power, p_price, p_uses, p_uses);
    perform add_points(p_team, -p_price, 'power_purchase', 'Bought ' || v_pow.name, 'control room');
    insert into power_sales (event_id, team_id, power_id, price) values (v_team.event_id, p_team, p_power, p_price);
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
  update power_sales set status = 'removed' where team_id = p_team and power_id = p_power and status = 'sold';
end $$;

create or replace function admin_reset_event(p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  delete from power_sales         where event_id = p_event;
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
