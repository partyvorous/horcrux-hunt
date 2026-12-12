-- Power: Freeze a Team.
--
--   * A team holding the power picks a rival. If the rival is serving a challenge the freeze is
--     "pending" and starts the moment the volunteer completes (or an admin ends) that challenge.
--     Otherwise it starts at once. It lasts events.settings.freeze_duration_s (default 10 min).
--   * A frozen team's portal is blocked (same overlay as an admin freeze, with a countdown). If it
--     is queued, it drops to the end of the queue view and cannot be served, but its real queue_pos
--     is never touched, so it returns to its original place the instant the freeze ends.
--   * The freezer sees the target's exact position on the Marauder's Map while the freeze is
--     pending or active. Admins and the volunteer at the target's location are notified.
--   * Freezes end lazily: tick_freezes() runs inside the RPCs that read state, and the control
--     room polls admin_tick(), so no scheduler is needed.

alter table teams add column freeze_until timestamptz;

alter table powers drop constraint powers_key_check;
alter table powers add constraint powers_key_check
  check (key in ('early_unlock', 'free_hint', 'snatch', 'freeze'));

create table power_freezes (
  id             uuid primary key default gen_random_uuid(),
  event_id       uuid not null references events (id) on delete cascade,
  by_team_id     uuid not null references teams (id) on delete cascade,
  target_team_id uuid not null references teams (id) on delete cascade,
  status         text not null default 'pending' check (status in ('pending', 'active', 'ended', 'cancelled')),
  created_at     timestamptz not null default now(),
  starts_at      timestamptz,
  ends_at        timestamptz
);
-- one open freeze per target
create unique index power_freezes_one_open on power_freezes (target_team_id) where status in ('pending', 'active');
create index power_freezes_by on power_freezes (by_team_id, status);

alter table power_freezes enable row level security;
create policy admin_all on power_freezes for all to authenticated using (true) with check (true);

-- the new power for new and existing events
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
      'Freeze a rival team for 10 minutes. Track them on the Marauder''s Map while it lasts.', 120, 1);
  return new;
end $$;

insert into powers (event_id, key, name, description, default_price, default_uses)
select e.id, 'freeze', 'Freeze a Team',
  'Freeze a rival team for 10 minutes. Track them on the Marauder''s Map while it lasts.', 120, 1
from events e
where not exists (select 1 from powers p where p.event_id = e.id and p.key = 'freeze');

alter table events alter column settings set default jsonb_build_object(
  'initial_points', 500,
  'hint_costs', jsonb_build_array(10, 20, 30, 50),
  'skip_penalty', 40,
  'standing_max_uses', 2,
  'standing_cluster_position', 1,
  'snatch_total', 100,
  'snatch_max_per_team', 50,
  'location_check', 1,
  'reach_min_members', 1,
  'freeze_penalty', 20,
  'freeze_radius_m', 40,
  'freeze_cooldown_s', 120,
  'freeze_duration_s', 600
);
update events set settings = jsonb_build_object('freeze_duration_s', 600) || settings where true;

-- ---------------------------------------------------------------------------------------------
-- Freeze engine
-- ---------------------------------------------------------------------------------------------
create or replace function activate_freeze(p_freeze uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  f power_freezes; v_dur int; v_by text; v_target text; v_mins int; v_st team_location_state;
begin
  select * into f from power_freezes where id = p_freeze and status = 'pending' for update;
  if not found then return; end if;
  v_dur := setting_int(f.event_id, 'freeze_duration_s', 600);
  v_mins := greatest(round(v_dur / 60.0), 1);
  select name into v_by from teams where id = f.by_team_id;
  select name into v_target from teams where id = f.target_team_id;

  update power_freezes
     set status = 'active', starts_at = now(), ends_at = now() + make_interval(secs => v_dur)
   where id = f.id;
  update teams
     set frozen = true, freeze_until = now() + make_interval(secs => v_dur), freeze_penalized_at = null
   where id = f.target_team_id;
  update members set freeze_lat = null, freeze_lng = null where team_id = f.target_team_id;

  perform push_notification(f.event_id, 'team', f.target_team_id, null, 'warning', 'frozen',
    'Your team is frozen',
    'A rival has frozen your team for ' || v_mins || ' minutes. You cannot move or act until it lifts.');
  perform push_notification(f.event_id, 'team', f.by_team_id, null, 'happy', 'freeze_started',
    'Freeze applied',
    v_target || ' is frozen for ' || v_mins || ' minutes. Track them on the Marauder''s Map.');
  perform push_notification(f.event_id, 'admin', f.target_team_id, null, 'warning', 'freeze',
    v_by || ' froze ' || v_target, v_target || ' is frozen for ' || v_mins || ' minutes.');

  select * into v_st from team_location_state
  where team_id = f.target_team_id and status in ('heading', 'reached');
  if found then
    perform push_notification(f.event_id, 'location', null, v_st.location_id, 'info', 'freeze',
      v_target || ' is frozen',
      case when v_st.status = 'reached'
        then 'Moved to the end of your queue for ' || v_mins || ' minutes. They return to their original place afterwards.'
        else 'They are on the way but frozen for ' || v_mins || ' minutes and cannot be served yet.' end,
      jsonb_build_object('team_id', f.target_team_id));
  end if;
end $$;

create or replace function activate_pending_freeze(p_team uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  select id into v from power_freezes
  where target_team_id = p_team and status = 'pending' order by created_at limit 1;
  if found then
    perform activate_freeze(v);
  end if;
end $$;

-- Lifts every freeze whose time is up.
create or replace function tick_freezes() returns void
language plpgsql security definer set search_path = public as $$
declare r record; v_st team_location_state;
begin
  for r in
    select id, name, event_id from teams
    where frozen and freeze_until is not null and freeze_until <= now()
    for update
  loop
    update teams set frozen = false, freeze_until = null, freeze_penalized_at = null where id = r.id;
    update members set freeze_lat = null, freeze_lng = null where team_id = r.id;
    update power_freezes set status = 'ended' where target_team_id = r.id and status = 'active';
    perform push_notification(r.event_id, 'team', r.id, null, 'info', 'unfrozen',
      'Freeze lifted', 'Your team may move again.');
    perform push_notification(r.event_id, 'admin', r.id, null, 'info', 'freeze_end',
      r.name || ' is no longer frozen', 'The timed freeze has ended.');
    select * into v_st from team_location_state where team_id = r.id and status in ('heading', 'reached');
    if found then
      perform push_notification(r.event_id, 'location', null, v_st.location_id, 'info', 'unfreeze',
        r.name || ' is back',
        case when v_st.status = 'reached' then 'They are back at their original place in your queue.'
             else 'They may continue to your location.' end,
        jsonb_build_object('team_id', r.id));
    end if;
  end loop;
end $$;

create or replace function player_freeze_targets(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_m members; v_team teams;
begin
  v_m := member_ctx(p_token);
  perform tick_freezes();
  select * into v_team from teams where id = v_m.team_id;
  return jsonb_build_object(
    'duration_s', setting_int(v_team.event_id, 'freeze_duration_s', 600),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object(
        'team_id', t.id, 'name', t.name,
        'state', case
          when t.frozen then 'frozen'
          when exists (select 1 from power_freezes f where f.target_team_id = t.id and f.status = 'pending') then 'pending'
          when exists (select 1 from team_location_state s where s.team_id = t.id and s.status = 'serving') then 'in_challenge'
          else 'free' end) order by t.name)
      from teams t where t.event_id = v_team.event_id and t.id <> v_team.id), '[]'::jsonb));
end $$;

create or replace function player_use_freeze(p_token uuid, p_target uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_team teams; v_target teams; v_tp team_powers; v_f power_freezes; v_serving boolean; v_mins int;
begin
  v_team := lock_team(p_token);
  perform assert_not_frozen(v_team);
  if p_target = v_team.id then
    raise exception 'You cannot freeze your own team';
  end if;
  perform tick_freezes();
  select * into v_target from teams where id = p_target and event_id = v_team.event_id for update;
  if not found then
    raise exception 'Team not found';
  end if;
  if v_target.frozen then
    raise exception '% is already frozen', v_target.name;
  end if;
  if exists (select 1 from power_freezes where target_team_id = p_target and status in ('pending', 'active')) then
    raise exception '% is already about to be frozen', v_target.name;
  end if;

  select tp.* into v_tp
  from team_powers tp join powers p on p.id = tp.power_id
  where tp.team_id = v_team.id and p.key = 'freeze' and tp.uses_left > 0
  order by tp.created_at limit 1
  for update of tp;
  if not found then
    raise exception 'Your team has no Freeze left';
  end if;
  update team_powers set uses_left = uses_left - 1 where id = v_tp.id;

  insert into power_freezes (event_id, by_team_id, target_team_id)
  values (v_team.event_id, v_team.id, p_target) returning * into v_f;

  v_serving := exists (select 1 from team_location_state where team_id = p_target and status = 'serving');
  if v_serving then
    v_mins := greatest(round(setting_int(v_team.event_id, 'freeze_duration_s', 600) / 60.0), 1);
    perform push_notification(v_team.event_id, 'team', v_team.id, null, 'info', 'freeze_armed',
      'Freeze armed',
      v_target.name || ' is in a challenge. The ' || v_mins || ' minute freeze begins the moment they finish. '
      || 'You can already track them on the Marauder''s Map.');
    perform push_notification(v_team.event_id, 'admin', v_target.id, null, 'warning', 'freeze',
      v_team.name || ' will freeze ' || v_target.name,
      v_target.name || ' is in a challenge. The freeze starts when it ends.');
    return jsonb_build_object('status', 'pending');
  end if;

  perform activate_freeze(v_f.id);
  return jsonb_build_object('status', 'active');
end $$;

create or replace function admin_tick() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  perform tick_freezes();
end $$;

-- Keeps every slot but swaps teams between them, so frozen teams that are shown last in the
-- queue keep their real places.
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
end $$;

-- The map: a freezer sees its targets' exact positions while the freeze is pending or active.
create or replace function player_map(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_m members;
begin
  v_m := member_ctx(p_token);
  perform tick_freezes();
  perform map_ping();
  return jsonb_build_object(
    'server_time', now(),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object(
        'key', t.id,
        'team_id', t.id,
        'name', t.name,
        'is_me', t.id = v_m.team_id,
        'tracked', tr.id is not null,
        'frozen', coalesce(tr.status = 'active', false),
        'lat', case when t.id = v_m.team_id or tr.id is not null then p.lat else (f.fz)[1] end,
        'lng', case when t.id = v_m.team_id or tr.id is not null then p.lng else (f.fz)[2] end,
        'accuracy', p.accuracy,
        'updated_at', p.updated_at))
      from (
        select distinct on (mp.team_id) mp.team_id, mp.lat, mp.lng, mp.accuracy, mp.updated_at
        from member_positions mp
        where mp.event_id = v_m.event_id and mp.updated_at > now() - interval '30 minutes'
        order by mp.team_id, mp.updated_at desc
      ) p
      join teams t on t.id = p.team_id
      left join power_freezes tr
        on tr.target_team_id = t.id and tr.by_team_id = v_m.team_id and tr.status in ('pending', 'active')
      cross join lateral (select fuzz_position(t.id, p.lat, p.lng) as fz) f
    ), '[]'::jsonb));
end $$;

revoke execute on function
  activate_freeze(uuid), activate_pending_freeze(uuid), tick_freezes()
from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Superseded functions (earlier versions in 0002 to 0006, now freeze-aware)
-- ---------------------------------------------------------------------------------------------

create or replace function lock_team(p_token uuid) returns teams
language plpgsql security definer set search_path = public as $$
declare v_m members; v_team teams; v_live boolean;
begin
  v_m := member_ctx(p_token);
  select * into v_team from teams where id = v_m.team_id for update;
  if v_team.frozen and v_team.freeze_until is not null and v_team.freeze_until <= now() then
    perform tick_freezes();
    select * into v_team from teams where id = v_m.team_id;
  end if;
  select is_active into v_live from events where id = v_team.event_id;
  if not coalesce(v_live, false) then
    raise exception 'This hunt is not live';
  end if;
  return v_team;
end $$;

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
      where o.location_id = v_att.location_id and o.status = 'reached' and o.queue_pos < v_att.queue_pos;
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
          'freeze_until', t.freeze_until)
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
  perform activate_pending_freeze(p_team);
end $$;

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
  perform activate_pending_freeze(v_st.team_id);
end $$;

create or replace function admin_set_frozen(p_team uuid, p_frozen boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_event uuid;
begin
  perform assert_admin();
  update teams set frozen = p_frozen, freeze_until = null where id = p_team returning event_id into v_event;
  if v_event is null then raise exception 'Team not found'; end if;
  update power_freezes set status = 'cancelled' where target_team_id = p_team and status in ('pending', 'active');
  -- every freeze or unfreeze starts a fresh movement baseline
  update members set freeze_lat = null, freeze_lng = null where team_id = p_team;
  update teams set freeze_penalized_at = null where id = p_team;
  if p_frozen then
    perform push_notification(v_event, 'team', p_team, null, 'warning', 'frozen',
      'Your team is frozen', 'Your team cannot move until the freeze is disabled.');
  else
    perform push_notification(v_event, 'team', p_team, null, 'info', 'unfrozen',
      'Freeze lifted', 'Your team may move again.');
  end if;
end $$;

create or replace function admin_map(p_event uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  perform tick_freezes();
  perform map_ping();
  return jsonb_build_object(
    'server_time', now(),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object(
        'key', mp.member_id, 'team_id', t.id, 'name', t.name || ' · ' || m.name, 'is_me', false,
        'frozen', t.frozen, 'lat', mp.lat, 'lng', mp.lng, 'accuracy', mp.accuracy,
        'updated_at', mp.updated_at))
      from member_positions mp
      join members m on m.id = mp.member_id
      join teams t on t.id = mp.team_id
      where mp.event_id = p_event and mp.updated_at > now() - interval '30 minutes'), '[]'::jsonb));
end $$;

create or replace function admin_reset_event(p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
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
