-- Two listed-only powers, and no skip-to-unlock for the final clue.
--
--   * death_eaters ("Reveal 2 Death Eaters Tasks") and head_start ("Early Head Start", 10 minutes)
--     are catalogue powers. They can be priced and assigned to teams like any other power and show
--     in a team's Powers list, but nothing in the app acts on them. The control room honours them in
--     person and can tick one off with admin_redeem_power.
--   * The final clue of a cluster (its last location) can never be opened by skipping earlier
--     clues. The skip option is hidden in the app and refused by the server.

alter table powers drop constraint powers_key_check;
alter table powers add constraint powers_key_check
  check (key in ('early_unlock', 'free_hint', 'snatch', 'freeze', 'skip_queue', 'death_eaters', 'head_start'));

insert into powers (event_id, key, name, description, default_price, default_uses)
select e.id, 'death_eaters', 'Reveal 2 Death Eaters Tasks',
  'Ask the organisers to reveal two Death Eaters tasks. Honoured in person by the control room.', 100, 1
from events e
where not exists (select 1 from powers p where p.event_id = e.id and p.key = 'death_eaters');

insert into powers (event_id, key, name, description, default_price, default_uses)
select e.id, 'head_start', 'Early Head Start',
  'Start 10 minutes ahead of the other teams. Honoured in person by the control room.', 100, 1
from events e
where not exists (select 1 from powers p where p.event_id = e.id and p.key = 'head_start');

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
      'Start 10 minutes ahead of the other teams. Honoured in person by the control room.', 100, 1);
  return new;
end $$;

-- Ticks off one use of a listed-only power once the organisers have honoured it.
create or replace function admin_redeem_power(p_team uuid, p_power uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_key text;
begin
  perform assert_admin();
  select key into v_key from powers where id = p_power;
  if v_key is null or v_key not in ('death_eaters', 'head_start') then
    raise exception 'Only the listed-only powers are ticked off by hand';
  end if;
  update team_powers set uses_left = uses_left - 1
   where team_id = p_team and power_id = p_power and uses_left > 0;
  if not found then
    raise exception 'That team has no uses left of this power';
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------
-- Superseded functions (earlier versions in 0002 and 0009)
-- ---------------------------------------------------------------------------------------------

create or replace function player_state(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_m members; v_team teams; v_ev events; v_cl clusters; v_has_cl boolean;
  v_locs jsonb := '[]'::jsonb; v_active jsonb := null;
  v_att team_location_state; v_attloc locations; v_sec location_secrets;
  v_ahead int := 0; v_qrank int := 0; v_standing_ok boolean := false;
begin
  v_m := member_ctx(p_token);
  perform tick_freezes();
  select * into v_team from teams where id = v_m.team_id;
  select * into v_ev from events where id = v_team.event_id;
  select * into v_cl from clusters where event_id = v_ev.id and is_active;
  v_has_cl := found;

  if v_has_cl then
    select coalesce(jsonb_agg(q.j order by q.pos), '[]'::jsonb) into v_locs
    from (
      select
        l.position as pos,
        jsonb_build_object(
          'id', l.id,
          'label', 'Clue ' || l.rn,
          'access', l.access,
          'status', s.status,
          'clue', case when l.access = 'locked' then null else l.clue end,
          'overloaded', l.overloaded,
          'allow_power_unlock', l.allow_power_unlock,
          -- the last clue of a cluster is never opened by skipping
          'allow_skip_unlock', l.allow_skip_unlock and exists (
              select 1 from locations nx where nx.cluster_id = l.cluster_id and nx.position > l.position),
          'points_awarded', s.points_awarded,
          'skip_count', case when l.access = 'locked' then (
              select count(*) from locations pl
              where pl.cluster_id = l.cluster_id and pl.position < l.position
                and not exists (
                  select 1 from team_location_state z
                  where z.team_id = v_team.id and z.location_id = pl.id
                    and z.status in ('completed', 'skipped'))
            ) else 0 end,
          'hints', case when l.access = 'locked' then '[]'::jsonb else (
              select coalesce(jsonb_agg(jsonb_build_object(
                  'id', h.id,
                  'number', h.number,
                  'kind', h.kind,
                  'cost', coalesce((v_ev.settings -> 'hint_costs' ->> (least(greatest(h.number, 1), 4) - 1))::int, 0),
                  'revealed', th.id is not null,
                  'used_power', coalesce(th.used_power, false),
                  'url', case when th.id is not null then h.url end
                ) order by h.number), '[]'::jsonb)
              from hints h
              left join team_hints th on th.hint_id = h.id and th.team_id = v_team.id
              where h.location_id = l.id and h.url <> ''
            ) end
        ) as j
      from (
        select x.*,
               row_number() over (order by x.position) as rn,
               location_access(v_team.id, x.id) as access
        from locations x
        where x.cluster_id = v_cl.id
      ) l
      left join team_location_state s on s.team_id = v_team.id and s.location_id = l.id
    ) q;
  end if;

  select * into v_att from team_location_state
  where team_id = v_team.id and status in ('heading', 'reached', 'serving');
  if found then
    select * into v_attloc from locations where id = v_att.location_id;
    select * into v_sec from location_secrets where location_id = v_att.location_id;
    select count(*) into v_ahead
    from team_location_state o
    where o.location_id = v_att.location_id and o.team_id <> v_team.id
      and not (select ot.frozen from teams ot where ot.id = o.team_id)
      and (o.status = 'serving'
           or (o.status = 'reached' and (v_att.status = 'heading' or o.queue_pos < v_att.queue_pos)));
    if v_att.status = 'reached' then
      select count(*) + 1 into v_qrank
      from team_location_state o
      where o.location_id = v_att.location_id and o.status = 'reached' and o.queue_pos < v_att.queue_pos
        and not (select ot.frozen from teams ot where ot.id = o.team_id);
    end if;
    v_active := jsonb_build_object(
      'location_id', v_att.location_id,
      'label', 'Clue ' || (select count(*) from locations z
                           where z.cluster_id = v_attloc.cluster_id and z.position <= v_attloc.position),
      'status', v_att.status,
      'ahead', v_ahead,
      'queue_rank', v_qrank,
      'eta_minutes', v_ahead * coalesce(v_sec.expected_minutes, 10),
      'expected_minutes', coalesce(v_sec.expected_minutes, 10),
      'overloaded', v_attloc.overloaded,
      'help_requested', v_att.help_requested,
      'priority', v_att.priority,
      'verify', (v_attloc.lat is not null and v_attloc.lng is not null
                 and setting_int(v_ev.id, 'location_check', 1) = 1),
      'mission', case when v_att.status = 'serving'
                 then jsonb_build_object('title', v_sec.mission_title, 'details', v_sec.mission_details) end
    );
  end if;

  v_standing_ok := v_has_cl
    and v_cl.position = coalesce((v_ev.settings ->> 'standing_cluster_position')::int, 1)
    and v_team.standing_used < coalesce((v_ev.settings ->> 'standing_max_uses')::int, 2);

  return jsonb_build_object(
    'member', jsonb_build_object('id', v_m.id, 'name', v_m.name, 'phone', v_m.phone),
    'team', jsonb_build_object(
      'id', v_team.id, 'name', v_team.name, 'founder_name', v_team.founder_name,
      'whatsapp_url', v_team.whatsapp_url, 'frozen', v_team.frozen, 'freeze_until', v_team.freeze_until,
      'points', team_points(v_team.id)),
    'event', jsonb_build_object(
      'id', v_ev.id, 'name', v_ev.name, 'is_active', v_ev.is_active, 'settings', v_ev.settings),
    'cluster', case when v_has_cl
      then jsonb_build_object('id', v_cl.id, 'name', v_cl.name, 'position', v_cl.position) end,
    'locations', v_locs,
    'active', v_active,
    'powers', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', tp.id, 'key', p.key, 'name', p.name, 'description', p.description,
          'uses_left', tp.uses_left, 'uses_total', tp.uses_total) order by p.name), '[]'::jsonb)
      from team_powers tp join powers p on p.id = tp.power_id
      where tp.team_id = v_team.id),
    'standing', jsonb_build_object(
      'used', v_team.standing_used,
      'max', coalesce((v_ev.settings ->> 'standing_max_uses')::int, 2),
      'available', v_standing_ok),
    'reach', (
      select jsonb_build_object(
        'check_id', c.id, 'location_id', c.location_id, 'expires_at', c.expires_at,
        'status', case when c.status = 'pending' and c.expires_at < now() then 'failed' else c.status end)
      from reach_checks c
      where c.team_id = v_team.id
      order by c.started_at desc limit 1),
    'freezes', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', pf.id, 'target', tt.name, 'status', pf.status, 'ends_at', pf.ends_at) order by pf.created_at), '[]'::jsonb)
      from power_freezes pf join teams tt on tt.id = pf.target_team_id
      where pf.by_team_id = v_team.id and pf.status in ('pending', 'active')),
    'snatch_pending', exists (select 1 from snatches where team_id = v_team.id and status = 'pending'),
    'notifications', (
      select coalesce(jsonb_agg(n.j order by n.id desc), '[]'::jsonb)
      from (
        select id, jsonb_build_object(
          'id', id, 'mood', mood, 'kind', kind, 'title', title, 'body', body,
          'created_at', created_at, 'data', data) as j
        from notifications
        where audience = 'team' and team_id = v_team.id
        order by id desc limit 40
      ) n)
  );
end $$;

create or replace function player_skip_unlock(p_token uuid, p_location uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_team teams; v_loc locations; v_pen int; v_n int := 0; r record; v_rn int;
begin
  v_team := lock_team(p_token);
  perform assert_not_frozen(v_team);

  select l.* into v_loc
  from locations l join clusters c on c.id = l.cluster_id
  where l.id = p_location and l.event_id = v_team.event_id and c.is_active;
  if not found then raise exception 'That location is not part of the active cluster'; end if;
  if not v_loc.allow_skip_unlock
     or not exists (select 1 from locations nx where nx.cluster_id = v_loc.cluster_id and nx.position > v_loc.position) then
    raise exception 'This clue cannot be opened by skipping';
  end if;
  if location_access(v_team.id, v_loc.id) <> 'locked' then
    raise exception 'This clue is not sealed';
  end if;
  if exists (select 1 from team_location_state
             where team_id = v_team.id and status in ('heading', 'reached', 'serving')) then
    raise exception 'Finish or leave your current quest first';
  end if;

  v_pen := setting_int(v_team.event_id, 'skip_penalty', 40);

  for r in
    select pl.id, pl.position
    from locations pl
    where pl.cluster_id = v_loc.cluster_id and pl.position < v_loc.position
      and not exists (
        select 1 from team_location_state x
        where x.team_id = v_team.id and x.location_id = pl.id and x.status in ('completed', 'skipped'))
    order by pl.position
  loop
    select count(*) into v_rn from locations z
     where z.cluster_id = v_loc.cluster_id and z.position <= r.position;
    insert into team_location_state (event_id, team_id, location_id, status)
    values (v_team.event_id, v_team.id, r.id, 'skipped')
    on conflict (team_id, location_id) do update set status = 'skipped', updated_at = now();
    perform add_points(v_team.id, -v_pen, 'skip', 'Skipped Clue ' || v_rn);
    v_n := v_n + 1;
  end loop;

  if v_n = 0 then
    raise exception 'Nothing to skip';
  end if;

  insert into team_location_state (event_id, team_id, location_id, status, unlocked_by)
  values (v_team.event_id, v_team.id, v_loc.id, 'unlocked', 'skip')
  on conflict (team_id, location_id) do update
    set status = 'unlocked', unlocked_by = 'skip', updated_at = now();

  perform push_notification(v_team.event_id, 'team', v_team.id, null, 'warning', 'skip',
    'Clues skipped',
    v_n || ' clue(s) skipped. ' || (v_n * v_pen) || ' points deducted. Skipped clues cannot be attempted again.');
  return v_n;
end $$;
