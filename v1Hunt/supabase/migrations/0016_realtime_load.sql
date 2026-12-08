-- Load hardening for a few hundred simultaneous screens.
--
--   1. broadcast_change used to send one realtime ping per changed row to the team topic and to
--      'ops' (every volunteer and admin). One action touching several rows (a state update, a
--      ledger row, a notification) meant several pings, and every ping made every listener refetch.
--      Pings are now sent at most once per topic per transaction.
--   2. map_ping broadcast on every map refresh from every viewer. It is now limited to one
--      broadcast per 8 seconds in total; the phones keep reporting for 25 seconds after each one.

create table if not exists map_watch (
  id        int primary key default 1 check (id = 1),
  last_ping timestamptz not null default 'epoch'
);
insert into map_watch (id) values (1) on conflict do nothing;
alter table map_watch enable row level security; -- no policies: only the functions below touch it

create or replace function broadcast_change() returns trigger
language plpgsql security definer set search_path = public, realtime as $$
declare
  j jsonb;
  tid text;
  k text;
begin
  begin
    j := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
    tid := case when tg_table_name = 'teams' then j ->> 'id' else j ->> 'team_id' end;

    if tg_argv[0] = 'team' and tid is not null then
      k := 'hunt.t_' || replace(tid, '-', '');
      if coalesce(current_setting(k, true), '') <> '1' then
        perform realtime.send('{}'::jsonb, 'changed', 'team:' || tid, false);
        perform set_config(k, '1', true); -- transaction-local
      end if;
    elsif tg_argv[0] = 'global' then
      if coalesce(current_setting('hunt.global', true), '') <> '1' then
        perform realtime.send('{}'::jsonb, 'changed', 'global', false);
        perform set_config('hunt.global', '1', true);
      end if;
    end if;

    if coalesce(current_setting('hunt.ops', true), '') <> '1' then
      perform realtime.send('{}'::jsonb, 'changed', 'ops', false);
      perform set_config('hunt.ops', '1', true);
    end if;
  exception when others then
    null; -- a failed ping must never block a write
  end;
  return null;
end $$;

create or replace function map_ping() returns void
language plpgsql security definer set search_path = public, realtime as $$
begin
  update map_watch set last_ping = now() where id = 1 and last_ping < now() - interval '8 seconds';
  if found then
    begin
      perform realtime.send('{}'::jsonb, 'watch', 'map', false);
    exception when others then
      null;
    end;
  end if;
end $$;

revoke execute on function map_ping(), broadcast_change() from public, anon, authenticated;
