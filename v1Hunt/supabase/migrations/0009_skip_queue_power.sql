-- Power: Skip the Queue (one use).
--
--   * A team waiting in a challenge queue can jump to the front. It is served right after the team
--     currently being served. If several teams use it, they are served in the order they used it.
--   * It cannot be used when already first, and the volunteer cannot serve anyone else while a
--     team that skipped the queue is waiting (frozen teams are ignored until their freeze ends).
--   * The real queue_pos is simply moved, so no other queue logic changes. Priority is cleared by a
--     trigger the moment a team leaves the "reached" state.

alter table team_location_state add column priority boolean not null default false;

create or replace function clear_priority() returns trigger
language plpgsql as $$
begin
  if new.status <> 'reached' then
    new.priority := false;
  end if;
  return new;
end $$;

create trigger tls_clear_priority before update on team_location_state
  for each row execute function clear_priority();

alter table powers drop constraint powers_key_check;
alter table powers add constraint powers_key_check
  check (key in ('early_unlock', 'free_hint', 'snatch', 'freeze', 'skip_queue'));

insert into powers (event_id, key, name, description, default_price, default_uses)
select e.id, 'skip_queue', 'Skip the Queue',
  'Jump to the front of a challenge queue. You are served right after the team currently being served. One use.', 100, 1
from events e
where not exists (select 1 from powers p where p.event_id = e.id and p.key = 'skip_queue');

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
      'Jump to the front of a challenge queue. You are served right after the team currently being served. One use.', 100, 1);
  return new;
end $$;

create or replace function player_use_skip_queue(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_team teams; v_st team_location_state; v_tp team_powers;
  v_ahead int; v_p double precision; v_n double precision; v_new double precision;
begin
  v_team := lock_team(p_token);
  perform assert_not_frozen(v_team);

  select * into v_st from team_location_state
  where team_id = v_team.id and status = 'reached' for update;
  if not found then
    raise exception 'You can only skip the queue while waiting in one';
  end if;
  if v_st.priority then
    raise exception 'Your team has already skipped this queue';
  end if;

  select count(*) into v_ahead
  from team_location_state o join teams ot on ot.id = o.team_id
  where o.location_id = v_st.location_id and o.status = 'reached' and o.team_id <> v_team.id
    and not ot.frozen and o.queue_pos < v_st.queue_pos;
  if v_ahead = 0 then
    raise exception 'You are already first in the queue';
  end if;

  select tp.* into v_tp
  from team_powers tp join powers p on p.id = tp.power_id
  where tp.team_id = v_team.id and p.key = 'skip_queue' and tp.uses_left > 0
  order by tp.created_at limit 1
  for update of tp;
  if not found then
    raise exception 'Your team has no Skip the Queue left';
  end if;
  update team_powers set uses_left = uses_left - 1 where id = v_tp.id;

  -- after any teams that already skipped, before everyone else
  select max(queue_pos) into v_p from team_location_state
  where location_id = v_st.location_id and status = 'reached' and priority and team_id <> v_team.id;
  select min(queue_pos) into v_n from team_location_state
  where location_id = v_st.location_id and status = 'reached' and not priority and team_id <> v_team.id;
  v_new := case
    when v_p is not null and v_n is not null then (v_p + v_n) / 2
    when v_p is not null then v_p + 1
    when v_n is not null then v_n - 1
    else v_st.queue_pos end;

  update team_location_state set queue_pos = v_new, priority = true, updated_at = now() where id = v_st.id;

  perform push_notification(v_team.event_id, 'team', v_team.id, null, 'happy', 'priority_set',
    'You skipped the queue', 'You are next in line, served right after the team currently being served.');
  perform push_notification(v_team.event_id, 'location', null, v_st.location_id, 'warning', 'priority',
    v_team.name || ' skipped the queue',
    'Serve them right after your current team. They are now first in your queue.',
    jsonb_build_object('team_id', v_team.id));
  perform push_notification(v_team.event_id, 'admin', v_team.id, v_st.location_id, 'info', 'priority',
    v_team.name || ' skipped the queue', v_team.name || ' used Skip the Queue and is now first in line.');

  return jsonb_build_object('passed', v_ahead);
end $$;

-- ---------------------------------------------------------------------------------------------
-- Superseded functions (earlier versions in 0003, 0004 and 0007, now priority-aware)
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
          'allow_skip_unlock', l.allow_skip_unlock,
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
      'expected_minutes', v_sec.expected_minutes, 'max_points', v_sec.max_points),
    'teams', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'state_id', s.id, 'team_id', t.id, 'name', t.name, 'status', s.status,
          'queue_pos', s.queue_pos, 'heading_at', s.heading_at, 'reached_at', s.reached_at,
          'serving_at', s.serving_at, 'help_requested', s.help_requested, 'frozen', t.frozen,
          'freeze_until', t.freeze_until, 'priority', s.priority)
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
  if not v_st.priority and exists (
    select 1 from team_location_state o join teams ot on ot.id = o.team_id
    where o.location_id = v_loc.id and o.status = 'reached' and o.priority and not ot.frozen
  ) then
    raise exception 'A team skipped the queue and must be served next';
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

create or replace function admin_reorder_queue(p_location uuid, p_state_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  with slots as (
    select s.queue_pos, row_number() over (order by s.queue_pos) as rn
    from team_location_state s
    where s.id = any (p_state_ids) and s.location_id = p_location and s.status = 'reached'
  ), want as (
    select o.id, o.ord from unnest(p_state_ids) with ordinality as o(id, ord)
  )
  update team_location_state s
     set queue_pos = sl.queue_pos, updated_at = now()
    from want w
    join slots sl on sl.rn = w.ord
   where s.id = w.id and s.location_id = p_location and s.status = 'reached';
  -- an explicit reorder by the control room overrides any skip-the-queue priority
  update team_location_state set priority = false where id = any (p_state_ids);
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
    end if;
  else
    insert into team_powers (event_id, team_id, power_id, price, uses_total, uses_left)
    values (v_team.event_id, p_team, p_power, p_price, p_uses, p_uses);
    perform add_points(p_team, -p_price, 'power_purchase', 'Bought ' || v_pow.name, 'control room');
  end if;
end $$;
