-- "This clue opens when": a rule for every sealed clue, and clues the control room holds back.
--
-- Until now a sealed clue opened strictly in sequence: once every earlier clue of its cluster was
-- completed or skipped. Each location now has an opening rule (only used while it is sealed):
--
--   previous  "The previous clue is finished" (the default, exactly the old behaviour: every earlier
--             clue in the cluster is completed or skipped)
--   clue      "A chosen clue is finished": it opens as soon as ONE named earlier clue of the same
--             cluster is completed or skipped, for each team on its own. Clues 2 to 5 can all say
--             "when Clue 1 is finished" and then open together, in any order.
--   admin     "The control room unlocks it": it never opens by itself. The control room opens it for a
--             team (admin_unlock_location) or for every team (admin_unlock_location_all), recorded in
--             location_grants, and can seal it again for a team that has not started it
--             (admin_lock_location).
--
-- Columns: locations.open_rule (check previous|clue|admin, default previous) and locations.open_after
-- (the clue a rule 'clue' waits for; set null when that clue is deleted). A trigger keeps them honest:
-- an unsealed clue has no rule, 'clue' needs an earlier clue of the same cluster. Existing locations
-- keep 'previous', so nothing changes for a hunt that was already built.
--
-- "Finished" means status completed or skipped, as before (a clue skipped to open a later one, or
-- skipped as a challenge, both count). A skipped challenge the control room unlocks again becomes an
-- open clue again (status 'unlocked'), whatever its rule.
--
-- How the rules meet the other ways of opening a clue:
--   * Early Unlock opens one sealed clue of rule 'previous' or 'clue' as before. It is refused for a
--     clue the control room holds ('admin').
--   * Skipping to open a clue: with 'previous' it skips every unfinished earlier clue (unchanged);
--     with 'clue' it skips only the one chosen clue (that is all that stands in the way), so the number
--     and the penalty follow what is really skipped. It is refused for a held ('admin') clue. Skipping
--     to open a LATER clue may still skip over a held clue the team has not been given, for the usual
--     penalty: the team then forfeits that clue (the control room can still unlock it again from the
--     Skipped challenges panel).
--   * A rule 'clue' whose chosen clue is no longer earlier in the cluster (after a reorder) or was
--     deleted falls back to 'previous', so a clue can never be stuck behind itself.
--   * A cluster has no "finished" logic of its own: the control room switches clusters by hand, and
--     the final clue of a cluster follows the same rules as any other (0025).
--
-- player_state sends, per clue, open_rule and open_after_label ("Clue 1") so the phone can say
-- "Opens when Clue 1 is finished" or "will be opened by the control room", skip_count that matches the
-- rule, and allow_power_unlock / allow_skip_unlock = false for a held clue. Cloning an event keeps the
-- rules (open_after is mapped to the cloned location) but not the grants, which belong to teams.
-- Resetting an event removes the grants.
--
-- Run after 0034. Functions redefined here: location_access (0002), player_use_early_unlock (0017),
-- player_skip_unlock (0028), player_state (0031), admin_clone_event (0031), admin_reset_event (0026).

-- ---------------------------------------------------------------------------------------------
-- Columns, grants table, trigger
-- ---------------------------------------------------------------------------------------------
alter table locations
  add column open_rule  text not null default 'previous' check (open_rule in ('previous', 'clue', 'admin')),
  add column open_after uuid references locations (id) on delete set null;

create or replace function locations_check_open_rule() returns trigger
language plpgsql as $$
begin
  -- the clue this one waited for was deleted (the foreign key set open_after to null): back to default
  if tg_op = 'UPDATE' and new.open_rule = 'clue' and new.open_after is null
     and old.open_rule = 'clue' and old.open_after is not null then
    new.open_rule := 'previous';
    return new;
  end if;
  -- an edit that does not touch the rule (name, clue text, position ...) is let through untouched
  if tg_op = 'UPDATE'
     and new.open_rule is not distinct from old.open_rule
     and new.open_after is not distinct from old.open_after
     and new.is_locked is not distinct from old.is_locked
     and new.cluster_id is not distinct from old.cluster_id then
    return new;
  end if;
  if not new.is_locked then
    new.open_rule := 'previous';  -- an unsealed clue is open from the start: no rule applies
  end if;
  if new.open_rule <> 'clue' then
    new.open_after := null;
  else
    if new.open_after is null then
      raise exception 'Choose the clue that must be finished first';
    end if;
    if not exists (
      select 1 from locations g
      where g.id = new.open_after and g.id <> new.id
        and g.cluster_id = new.cluster_id and g.position < new.position
    ) then
      raise exception 'The chosen clue must be an earlier clue in the same cluster';
    end if;
  end if;
  return new;
end $$;

create trigger locations_open_rule_check before insert or update on locations
  for each row execute function locations_check_open_rule();

-- which clues the control room has opened for which team (only used by clues with rule 'admin')
create table location_grants (
  team_id     uuid not null references teams (id) on delete cascade,
  location_id uuid not null references locations (id) on delete cascade,
  event_id    uuid not null references events (id) on delete cascade,
  granted_at  timestamptz not null default now(),
  granted_by  text not null default 'control room',
  primary key (team_id, location_id)
);
create index location_grants_location on location_grants (location_id);

alter table location_grants enable row level security;
create policy admin_all on location_grants for all to authenticated using (true) with check (true);
grant select, insert, update, delete on location_grants to authenticated;
create trigger bc_location_grants after insert or update or delete on location_grants
  for each row execute function broadcast_change('team');

-- ---------------------------------------------------------------------------------------------
-- The rule that really applies to a location: 'previous' | 'clue' | 'admin'
-- ---------------------------------------------------------------------------------------------
create or replace function location_open_rule(p_loc uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
           when not l.is_locked then 'previous'
           when l.open_rule = 'admin' then 'admin'
           when l.open_rule = 'clue' and exists (
                  select 1 from locations g
                  where g.id = l.open_after and g.cluster_id = l.cluster_id and g.position < l.position)
             then 'clue'
           else 'previous'
         end
  from locations l where l.id = p_loc
$$;

revoke execute on function location_open_rule(uuid) from public, anon, authenticated;
revoke execute on function locations_check_open_rule() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- location_access (was 0002): 'done' | 'active' | 'open' | 'locked' for one team + location
-- ---------------------------------------------------------------------------------------------
create or replace function location_access(p_team uuid, p_loc uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare l locations; s text; unfinished int; v_rule text;
begin
  select * into l from locations where id = p_loc;
  select status into s from team_location_state where team_id = p_team and location_id = p_loc;
  if s in ('completed', 'skipped') then return 'done'; end if;
  if s in ('heading', 'reached', 'serving') then return 'active'; end if;
  if s = 'unlocked' or not l.is_locked then return 'open'; end if;

  v_rule := location_open_rule(p_loc);
  if v_rule = 'admin' then
    -- held by the control room: open only for a team it has unlocked
    if exists (select 1 from location_grants g where g.team_id = p_team and g.location_id = p_loc) then
      return 'open';
    end if;
    return 'locked';
  end if;
  if v_rule = 'clue' then
    -- opens when the one chosen clue is finished (completed or skipped)
    if exists (
      select 1 from team_location_state x
      where x.team_id = p_team and x.location_id = l.open_after and x.status in ('completed', 'skipped')
    ) then
      return 'open';
    end if;
    return 'locked';
  end if;

  -- 'previous': every earlier clue of the cluster is finished
  select count(*) into unfinished
  from locations pl
  where pl.cluster_id = l.cluster_id
    and pl.position < l.position
    and not exists (
      select 1 from team_location_state x
      where x.team_id = p_team and x.location_id = pl.id and x.status in ('completed', 'skipped'));
  if unfinished = 0 then return 'open'; end if;
  return 'locked';
end $$;

-- ---------------------------------------------------------------------------------------------
-- player_use_early_unlock (was 0017): never for a clue the control room holds
-- ---------------------------------------------------------------------------------------------
create or replace function player_use_early_unlock(p_token uuid, p_location uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_team teams; v_loc locations; v_tp team_powers;
begin
  v_team := lock_team(p_token);

  select l.* into v_loc
  from locations l join clusters c on c.id = l.cluster_id
  where l.id = p_location and l.event_id = v_team.event_id and c.is_active;
  if not found then raise exception 'That location is not part of the active cluster'; end if;
  if location_open_rule(v_loc.id) = 'admin' then
    raise exception 'This clue will be opened by the control room';
  end if;
  if not v_loc.allow_power_unlock then
    raise exception 'This clue cannot be unlocked with a power';
  end if;
  if location_access(v_team.id, v_loc.id) <> 'locked' then
    raise exception 'This clue is not sealed';
  end if;

  select tp.* into v_tp
  from team_powers tp join powers p on p.id = tp.power_id
  where tp.team_id = v_team.id and p.key = 'early_unlock' and tp.uses_left > 0
  order by tp.created_at limit 1
  for update of tp;
  if not found then
    raise exception 'Your team has no Early Unlock left';
  end if;
  update team_powers set uses_left = uses_left - 1 where id = v_tp.id;

  insert into team_location_state (event_id, team_id, location_id, status, unlocked_by)
  values (v_team.event_id, v_team.id, v_loc.id, 'unlocked', 'power')
  on conflict (team_id, location_id) do update
    set status = 'unlocked', unlocked_by = 'power', updated_at = now();
end $$;

-- ---------------------------------------------------------------------------------------------
-- player_skip_unlock (was 0028): the clues it skips follow the opening rule; never a held clue
-- ---------------------------------------------------------------------------------------------
create or replace function player_skip_unlock(p_token uuid, p_location uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_team teams; v_loc locations; v_pen int; v_n int := 0; r record; v_rn int; v_rule text;
begin
  v_team := lock_team(p_token);
  perform assert_not_frozen(v_team);

  select l.* into v_loc
  from locations l join clusters c on c.id = l.cluster_id
  where l.id = p_location and l.event_id = v_team.event_id and c.is_active;
  if not found then raise exception 'That location is not part of the active cluster'; end if;
  v_rule := location_open_rule(v_loc.id);
  if v_rule = 'admin' then
    raise exception 'This clue will be opened by the control room';
  end if;
  if not v_loc.allow_skip_unlock then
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
    where pl.cluster_id = v_loc.cluster_id
      -- 'previous': every unfinished earlier clue; 'clue': only the one chosen clue
      and ((v_rule = 'previous' and pl.position < v_loc.position)
           or (v_rule = 'clue' and pl.id = v_loc.open_after))
      and not exists (
        select 1 from team_location_state x
        where x.team_id = v_team.id and x.location_id = pl.id and x.status in ('completed', 'skipped'))
    order by pl.position
  loop
    select count(*) into v_rn from locations z
     where z.cluster_id = v_loc.cluster_id and z.position <= r.position;
    insert into team_location_state (event_id, team_id, location_id, status, skip_kind, skipped_at)
    values (v_team.event_id, v_team.id, r.id, 'skipped', 'clue', now())
    on conflict (team_id, location_id) do update
      set status = 'skipped', skip_kind = 'clue', skipped_at = now(), updated_at = now();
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

-- ---------------------------------------------------------------------------------------------
-- player_state (was 0031): open_rule, open_after_label, and skip_count / allow_* that follow the rule
-- ---------------------------------------------------------------------------------------------
create or replace function player_state(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_m members; v_team teams; v_ev events; v_cl clusters; v_has_cl boolean;
  v_locs jsonb := '[]'::jsonb; v_active jsonb := null;
  v_att team_location_state; v_attloc locations; v_sec location_secrets;
  v_ahead int := 0; v_qrank int := 0; v_standing_ok boolean := false;
  v_has_wait boolean := false; v_wait jsonb := '{}'::jsonb;
  v_stage_total int := 0; v_stage_cur int := 0; v_staged boolean := false; v_stages jsonb := '[]'::jsonb;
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
          -- a clue the control room holds can be opened by neither a power nor a skip
          'allow_power_unlock', l.allow_power_unlock and l.eff_rule <> 'admin',
          'allow_skip_unlock', l.allow_skip_unlock and l.eff_rule <> 'admin',
          'open_rule', l.eff_rule,
          'open_after_label', case when l.eff_rule = 'clue' then (
              select 'Clue ' || (select count(*) from locations z
                                 where z.cluster_id = g.cluster_id and z.position <= g.position)
              from locations g where g.id = l.open_after) end,
          'points_awarded', s.points_awarded,
          'wait', case when v_has_wait and l.access <> 'done' then v_wait -> (l.id::text) end,
          -- what skipping would skip: nothing for a held clue, the one chosen clue for rule 'clue',
          -- every unfinished earlier clue for 'previous'
          'skip_count', case when l.access <> 'locked' or l.eff_rule = 'admin' then 0
                             when l.eff_rule = 'clue' then 1
                             else (
              select count(*) from locations pl
              where pl.cluster_id = l.cluster_id and pl.position < l.position
                and not exists (
                  select 1 from team_location_state z
                  where z.team_id = v_team.id and z.location_id = pl.id
                    and z.status in ('completed', 'skipped'))
            ) end,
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
               location_access(v_team.id, x.id) as access,
               location_open_rule(x.id) as eff_rule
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

    -- a staged mission: only the stages up to the team's current one are ever sent
    if v_att.status = 'serving' and coalesce(v_sec.staged, false) then
      select count(*) into v_stage_total from mission_stages where location_id = v_att.location_id;
      v_staged := v_stage_total > 0;
      if v_staged then
        v_stage_cur := least(v_att.stage_index, v_stage_total - 1);
        -- like the details of a timed mission, the text waits until the team has revealed it
        if not (coalesce(v_sec.timed, false) and v_att.mission_started_at is null) then
          select coalesce(jsonb_agg(jsonb_build_object(
                   'index', r.idx, 'title', r.title, 'description', r.description) order by r.idx), '[]'::jsonb)
            into v_stages
          from (
            select ms.title, ms.description, (row_number() over (order by ms.position) - 1)::int as idx
            from mission_stages ms where ms.location_id = v_att.location_id
          ) r
          where r.idx <= v_stage_cur;
        end if;
      end if;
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
          -- a timed mission stays closed until the team reveals it: that is when its clock starts.
          -- A staged mission has no single details text: its stages carry the text instead.
          'details', case when v_staged or (coalesce(v_sec.timed, false) and v_att.mission_started_at is null)
                          then null else v_sec.mission_details end,
          'timed', coalesce(v_sec.timed, false) or v_att.mission_started_at is not null,
          'reading_seconds', coalesce(v_sec.reading_seconds, 0),
          'mission_seconds', coalesce(v_sec.mission_seconds, 0),
          'started_at', v_att.mission_started_at,
          'reading_ends_at', v_att.reading_ends_at,
          'mission_ends_at', v_att.mission_ends_at,
          'staged', v_staged,
          'stage_index', v_stage_cur,
          'stage_total', v_stage_total,
          'stages', v_stages,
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
-- admin_clone_event (was 0031): the opening rules come along
-- ---------------------------------------------------------------------------------------------
create or replace function admin_clone_event(p_src uuid, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_new uuid; c record; l record; v_cl uuid; v_loc uuid; v_map jsonb := '{}'::jsonb; v_after uuid;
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
      v_map := v_map || jsonb_build_object(l.id::text, v_loc::text);

      insert into location_secrets (location_id, password, mission_title, mission_details,
                                    expected_minutes, max_points, timed, reading_seconds, mission_seconds,
                                    staged)
      select v_loc, password, mission_title, mission_details, expected_minutes, max_points,
             timed, reading_seconds, mission_seconds, staged
      from location_secrets where location_id = l.id;

      insert into mission_stages (location_id, position, title, description)
      select v_loc, position, title, description from mission_stages where location_id = l.id;

      insert into hints (location_id, number, kind, url, body)
      select v_loc, number, kind, url, body from hints where location_id = l.id;

      insert into death_eater_tasks (event_id, title, description, location_id)
      select v_new, title, description, v_loc from death_eater_tasks where location_id = l.id;
    end loop;
  end loop;

  -- the opening rules, now that every cloned location has its new id. A rule 'clue' keeps pointing at
  -- the same clue in the copy; one whose chosen clue is no longer an earlier clue stays 'previous'.
  for l in select * from locations where event_id = p_src and is_locked and open_rule <> 'previous' loop
    v_loc := (v_map ->> l.id::text)::uuid;
    if l.open_rule = 'admin' then
      update locations set open_rule = 'admin' where id = v_loc;
    elsif l.open_after is not null and (v_map ->> l.open_after::text) is not null then
      v_after := (v_map ->> l.open_after::text)::uuid;
      update locations n set open_rule = 'clue', open_after = v_after
       where n.id = v_loc
         and exists (select 1 from locations g
                     where g.id = v_after and g.cluster_id = n.cluster_id and g.position < n.position);
    end if;
  end loop;

  -- tasks not yet tied to a location come along too
  insert into death_eater_tasks (event_id, title, description)
  select v_new, title, description from death_eater_tasks where event_id = p_src and location_id is null;
  return v_new;
end $$;

-- ---------------------------------------------------------------------------------------------
-- admin_reset_event (was 0026): the clues the control room opened are play data and are removed too
-- ---------------------------------------------------------------------------------------------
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
  delete from location_grants     where event_id = p_event;
  delete from team_location_state where event_id = p_event;
  delete from team_powers         where event_id = p_event;
  delete from ledger              where event_id = p_event;
  update teams     set frozen = false, freeze_until = null, standing_used = 0, freeze_penalized_at = null where event_id = p_event;
  update teams set active = true, inactive_reason = '', active_since = now(), together_state = 'unknown',
                   together_detail = null, together_request_id = null, together_request_at = null,
                   together_checked_at = null, together_alerted_at = null
   where event_id = p_event;
  -- every player is removed from their team: the roster starts empty and everyone logs in again
  delete from members where event_id = p_event;
  update locations set overloaded = false                where event_id = p_event;
  update clusters  set is_active = false                 where event_id = p_event;
  update volunteers set location_id = null
   where location_id in (select id from locations where event_id = p_event);
end $$;

-- ---------------------------------------------------------------------------------------------
-- Control room: open a held clue for one team, for every team, or seal it again
-- ---------------------------------------------------------------------------------------------
create or replace function admin_unlock_location(p_team uuid, p_location uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_team teams; v_loc locations; v_status text; v_rn int;
begin
  perform assert_admin();
  select * into v_team from teams where id = p_team;
  if not found then raise exception 'Team not found'; end if;
  select * into v_loc from locations where id = p_location and event_id = v_team.event_id;
  if not found then raise exception 'Clue not found'; end if;
  if location_open_rule(v_loc.id) <> 'admin' then
    raise exception 'This clue is not held by the control room';
  end if;

  select status into v_status from team_location_state where team_id = p_team and location_id = p_location;
  if v_status = 'completed' then
    raise exception '% has already completed this clue', v_team.name;
  end if;
  if v_status = 'skipped' then
    raise exception '% skipped this clue. Reopen it from Skipped challenges instead', v_team.name;
  end if;
  if v_status is not null or exists (
    select 1 from location_grants g where g.team_id = p_team and g.location_id = p_location
  ) then
    raise exception '% already has this clue open', v_team.name;
  end if;

  insert into location_grants (team_id, location_id, event_id)
  values (p_team, p_location, v_team.event_id);

  select count(*) into v_rn from locations z
   where z.cluster_id = v_loc.cluster_id and z.position <= v_loc.position;
  perform push_notification(v_team.event_id, 'team', p_team, null, 'happy', 'unlocked',
    'A sealed clue has been opened for you',
    'The control room opened Clue ' || v_rn || ' for your team. Head there when you are ready.');
end $$;

-- every team of the event that does not have the clue yet; returns how many teams it opened it for
create or replace function admin_unlock_location_all(p_location uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v_loc locations; r record; v_rn int; v_n int := 0;
begin
  perform assert_admin();
  select * into v_loc from locations where id = p_location;
  if not found then raise exception 'Clue not found'; end if;
  if location_open_rule(v_loc.id) <> 'admin' then
    raise exception 'This clue is not held by the control room';
  end if;
  select count(*) into v_rn from locations z
   where z.cluster_id = v_loc.cluster_id and z.position <= v_loc.position;

  for r in
    select t.id, t.event_id
    from teams t
    where t.event_id = v_loc.event_id
      and not exists (select 1 from location_grants g where g.team_id = t.id and g.location_id = p_location)
      -- a team that already has a row for this clue (open, started, completed or skipped) is left alone
      and not exists (select 1 from team_location_state s where s.team_id = t.id and s.location_id = p_location)
    order by t.name
  loop
    insert into location_grants (team_id, location_id, event_id) values (r.id, p_location, r.event_id);
    perform push_notification(r.event_id, 'team', r.id, null, 'happy', 'unlocked',
      'A sealed clue has been opened for you',
      'The control room opened Clue ' || v_rn || ' for your team. Head there when you are ready.');
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- seal it again for a team that has not started it
create or replace function admin_lock_location(p_team uuid, p_location uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_team teams; v_loc locations; v_rn int;
begin
  perform assert_admin();
  select * into v_team from teams where id = p_team;
  if not found then raise exception 'Team not found'; end if;
  select * into v_loc from locations where id = p_location and event_id = v_team.event_id;
  if not found then raise exception 'Clue not found'; end if;
  if exists (select 1 from team_location_state where team_id = p_team and location_id = p_location) then
    raise exception '% has already started this clue, so it cannot be sealed again', v_team.name;
  end if;
  delete from location_grants where team_id = p_team and location_id = p_location;
  if not found then
    raise exception '% has not been given this clue', v_team.name;
  end if;
  select count(*) into v_rn from locations z
   where z.cluster_id = v_loc.cluster_id and z.position <= v_loc.position;
  perform push_notification(v_team.event_id, 'team', p_team, null, 'info', 'sealed',
    'A clue has been sealed again',
    'The control room sealed Clue ' || v_rn || ' again. It will be opened for your team later.');
end $$;

revoke execute on function admin_unlock_location(uuid, uuid) from public, anon;
grant execute on function admin_unlock_location(uuid, uuid) to authenticated;
revoke execute on function admin_unlock_location_all(uuid) from public, anon;
grant execute on function admin_unlock_location_all(uuid) to authenticated;
revoke execute on function admin_lock_location(uuid, uuid) from public, anon;
grant execute on function admin_lock_location(uuid, uuid) to authenticated;
