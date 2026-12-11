-- The two shared functions, redefined once for timed missions (0027), skipped challenges (0028) and
-- the wait-time and custom powers (0029). Run this one after those three.
--
-- player_state (was 0025)
--   * the active mission carries its timing: timed, the deadlines and the server's clock. A timed
--     mission's details are only sent once the team has revealed it (that is when its clock starts).
--   * a challenge the team skipped itself is sealed: no clue text, no hints, no mission, and a
--     skip_kind of 'challenge' so the screen can say so.
--   * a team holding the wait_times power (and only such a team) gets, for each location of the
--     active cluster that is not finished, `wait`: { minutes, serving, waiting }.
--     The estimate is for a team arriving now (the viewing team itself is never counted):
--       wait = (shortest time left among the teams being served, 0 if none)
--              + (teams waiting in the queue, not frozen) x (the full time one team needs)
--     * time one team needs: reading + mission time for a timed location, else the approximate
--       minutes per team.
--     * time left for a team being served: its mission deadline when it has revealed a timed
--       mission, else (time one team needs) - (time since serving began); never less than a minute
--       while it is still being served, so an overdue team does not read as no wait.
--     * teams being served are treated as working in parallel (the next team can start as soon as
--       the first of them is done); the queue behind them is sequential. Teams still on their way
--       are not counted. Rounded up to whole minutes. One aggregate query for the whole cluster.
--   * each power also carries its stone colour and whether the control room made it.
--
-- admin_clone_event (was 0019)
--   * copies the new mission timing, custom powers, and the "in the auction" flags.

create or replace function player_state(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_m members; v_team teams; v_ev events; v_cl clusters; v_has_cl boolean;
  v_locs jsonb := '[]'::jsonb; v_active jsonb := null;
  v_att team_location_state; v_attloc locations; v_sec location_secrets;
  v_ahead int := 0; v_qrank int := 0; v_standing_ok boolean := false;
  v_has_wait boolean := false; v_wait jsonb := '{}'::jsonb;
begin
  v_m := member_ctx(p_token);
  perform tick_freezes();
  select * into v_team from teams where id = v_m.team_id;
  select * into v_ev from events where id = v_team.event_id;
  select * into v_cl from clusters where event_id = v_ev.id and is_active;
  v_has_cl := found;

  -- the wait-time power: one aggregate over the active cluster's locations, only for its holders
  if v_has_cl then
    select exists (
      select 1 from team_powers tp join powers p on p.id = tp.power_id
      where tp.team_id = v_team.id and p.key = 'wait_times' and tp.uses_left > 0
    ) into v_has_wait;
    if v_has_wait then
      select coalesce(jsonb_object_agg(w.location_id::text, w.j), '{}'::jsonb) into v_wait
      from (
        select l.id as location_id,
               jsonb_build_object(
                 'minutes', ceil((coalesce(a.min_left, 0) + coalesce(a.waiting, 0) * d.secs) / 60.0)::int,
                 'serving', coalesce(a.serving, 0),
                 'waiting', coalesce(a.waiting, 0)) as j
        from locations l
        left join location_secrets sc on sc.location_id = l.id
        cross join lateral (
          select case when coalesce(sc.timed, false)
                      then sc.reading_seconds + sc.mission_seconds
                      else coalesce(sc.expected_minutes, 10) * 60 end as secs
        ) d
        left join lateral (
          select count(*) filter (where s.status = 'serving')::int as serving,
                 count(*) filter (where s.status = 'reached' and not t.frozen)::int as waiting,
                 min(greatest(
                       case when s.mission_ends_at is not null
                            then extract(epoch from s.mission_ends_at - now())
                            else d.secs - extract(epoch from now() - coalesce(s.serving_at, now())) end,
                       60)) filter (where s.status = 'serving') as min_left
          from team_location_state s join teams t on t.id = s.team_id
          where s.location_id = l.id and s.team_id <> v_team.id and s.status in ('serving', 'reached')
        ) a on true
        where l.cluster_id = v_cl.id
      ) w;
    end if;
  end if;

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
          'skip_kind', case when s.status = 'skipped' then coalesce(s.skip_kind, 'clue') end,
          'clue', case when l.access = 'locked' or (s.status = 'skipped' and s.skip_kind = 'challenge')
                       then null else l.clue end,
          'overloaded', l.overloaded,
          'allow_power_unlock', l.allow_power_unlock,
          'allow_skip_unlock', l.allow_skip_unlock,
          'points_awarded', s.points_awarded,
          'wait', case when v_has_wait and l.access <> 'done' then v_wait -> (l.id::text) end,
          'skip_count', case when l.access = 'locked' then (
              select count(*) from locations pl
              where pl.cluster_id = l.cluster_id and pl.position < l.position
                and not exists (
                  select 1 from team_location_state z
                  where z.team_id = v_team.id and z.location_id = pl.id
                    and z.status in ('completed', 'skipped'))
            ) else 0 end,
          'hints', case when l.access = 'locked' or (s.status = 'skipped' and s.skip_kind = 'challenge')
              then '[]'::jsonb else (
              select coalesce(jsonb_agg(jsonb_build_object(
                  'id', h.id,
                  'number', h.number,
                  'kind', h.kind,
                  'cost', coalesce((v_ev.settings -> 'hint_costs' ->> (least(greatest(h.number, 1), 4) - 1))::int, 0),
                  'revealed', th.id is not null,
                  'used_power', coalesce(th.used_power, false),
                  'url', case when th.id is not null then h.url end,
                  'body', case when th.id is not null then h.body end
                ) order by h.number), '[]'::jsonb)
              from hints h
              left join team_hints th on th.hint_id = h.id and th.team_id = v_team.id
              where h.location_id = l.id and (case when h.kind = 'text' then h.body else h.url end) <> ''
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
      'mission', case when v_att.status = 'serving' then jsonb_build_object(
          'title', v_sec.mission_title,
          -- a timed mission stays closed until the team reveals it: that is when its clock starts
          'details', case when coalesce(v_sec.timed, false) and v_att.mission_started_at is null
                          then null else v_sec.mission_details end,
          'timed', coalesce(v_sec.timed, false) or v_att.mission_started_at is not null,
          'reading_seconds', coalesce(v_sec.reading_seconds, 0),
          'mission_seconds', coalesce(v_sec.mission_seconds, 0),
          'started_at', v_att.mission_started_at,
          'reading_ends_at', v_att.reading_ends_at,
          'mission_ends_at', v_att.mission_ends_at,
          'server_now', now()) end
    );
  end if;

  v_standing_ok := v_has_cl
    and v_cl.position = coalesce((v_ev.settings ->> 'standing_cluster_position')::int, 1)
    and v_team.standing_used < coalesce((v_ev.settings ->> 'standing_max_uses')::int, 2);

  return jsonb_build_object(
    'server_now', now(),
    'member', jsonb_build_object('id', v_m.id, 'name', v_m.name, 'phone', v_m.phone),
    'team', jsonb_build_object(
      'id', v_team.id, 'name', v_team.name, 'founder_name', v_team.founder_name,
      'whatsapp_url', v_team.whatsapp_url, 'frozen', v_team.frozen, 'freeze_until', v_team.freeze_until,
      'active', v_team.active, 'inactive_reason', v_team.inactive_reason,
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
          'color', p.color, 'is_custom', p.is_custom,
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
    'tracking', tracking_snapshot(v_team.id, v_m.id),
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

-- ---------------------------------------------------------------------------------------------
-- admin_clone_event (was 0019)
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

  -- the insert trigger seeded the built-in powers; align them with the source
  update powers np
     set name = sp.name, description = sp.description,
         default_price = sp.default_price, default_uses = sp.default_uses,
         in_auction = sp.in_auction
    from powers sp
   where sp.event_id = p_src and sp.key = np.key and np.event_id = v_new;

  -- the powers the control room created come along too
  insert into powers (event_id, key, name, description, default_price, default_uses, color, is_custom, in_auction)
  select v_new, key, name, description, default_price, default_uses, color, true, in_auction
  from powers where event_id = p_src and is_custom;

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
                                    expected_minutes, max_points, timed, reading_seconds, mission_seconds)
      select v_loc, password, mission_title, mission_details, expected_minutes, max_points,
             timed, reading_seconds, mission_seconds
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
