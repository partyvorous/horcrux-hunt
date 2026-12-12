-- Missions with stages.
--
--   * A location's mission can be switched to "has stages" (location_secrets.staged). Its stages live
--     in mission_stages: an ordered list, each with a title and a description (rich text, stored as
--     HTML like the clue and the mission details). Not staged = the mission works exactly as before
--     and the stages (if any were typed earlier) are kept but ignored. The old mission title stays and
--     names the mission as a whole; the old mission details are kept, unused, while the mission is staged.
--   * team_location_state.stage_index is the stage a served team is on (0-based). It is set to 0 when
--     the team starts being served, and a trigger puts it back to 0 whenever the row stops being
--     'serving' (sent back to the queue, left, skipped, completed), whatever function did it.
--   * volunteer_next_stage moves a served team to its next stage. volunteer_complete refuses a staged
--     mission until the team is on its last stage.
--   * player_state sends a served team only stages 0..current (earlier ones with their text, the
--     current one open); later stages are never sent. A timed staged mission still keeps its text back
--     until the team reveals it, like the mission details. The timing (0027) belongs to the whole
--     mission, not to a stage.
--   * volunteer_state sends the stage titles of the location and, per served team, its stage.
--   * A staged mission with no stages at all (inconsistent data) behaves as a normal mission
--     everywhere: "staged" below always means the flag is on AND at least one stage exists.
--   * admin_save_stages replaces a location's stages and sets the flag in one transaction, so
--     reordering and deleting never trip the unique position constraint.
--   * admin_clone_event copies the flag and the stages. admin_reset_event needs no change (it deletes
--     the team rows, and the stages are hunt content, kept). Deleting a location, cluster or event
--     removes its stages by cascade.
--
-- Run after 0030 (it redefines player_state and admin_clone_event as 0030 left them, plus stages).

-- ---------------------------------------------------------------------------------------------
-- Tables and columns
-- ---------------------------------------------------------------------------------------------
alter table location_secrets
  add column staged boolean not null default false;

create table mission_stages (
  id          uuid primary key default gen_random_uuid(),
  location_id uuid not null references locations (id) on delete cascade,
  position    int  not null,
  title       text not null default '',
  description text not null default '',
  created_at  timestamptz not null default now(),
  unique (location_id, position)
);
create index mission_stages_location on mission_stages (location_id, position);

alter table mission_stages enable row level security;
create policy admin_all on mission_stages for all to authenticated using (true) with check (true);
grant select, insert, update, delete on mission_stages to authenticated;
-- a change to the stages also nudges the players and volunteers watching that hunt
create trigger bc_mission_stages after insert or update or delete on mission_stages
  for each row execute function broadcast_change('global');

alter table team_location_state
  add column stage_index int not null default 0 check (stage_index >= 0);

create or replace function reset_stage_index() returns trigger
language plpgsql as $$
begin
  if new.status <> 'serving' then
    new.stage_index := 0;
  end if;
  return new;
end $$;

create trigger tls_reset_stage before insert or update on team_location_state
  for each row execute function reset_stage_index();

-- ---------------------------------------------------------------------------------------------
-- admin_save_stages: replace a location's stages and set the "has stages" switch, atomically
--   p_stages: [{ "title": "...", "description": "<p>...</p>" }, ...] in order
-- ---------------------------------------------------------------------------------------------
create or replace function admin_save_stages(p_location uuid, p_staged boolean, p_stages jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare v_n int; v_blank int;
begin
  perform assert_admin();
  if not exists (select 1 from locations where id = p_location) then
    raise exception 'Location not found';
  end if;
  if p_stages is null or jsonb_typeof(p_stages) <> 'array' then
    raise exception 'The stages must be a list';
  end if;
  v_n := jsonb_array_length(p_stages);
  if v_n > 100 then
    raise exception 'A mission can have up to 100 stages';
  end if;
  if coalesce(p_staged, false) then
    if v_n = 0 then
      raise exception 'Add at least one stage, or turn off "Mission has stages"';
    end if;
    select count(*) into v_blank
    from jsonb_array_elements(p_stages) e
    where length(trim(coalesce(e ->> 'title', ''))) = 0;
    if v_blank > 0 then
      raise exception 'Every stage needs a title';
    end if;
  end if;

  delete from mission_stages where location_id = p_location;
  insert into mission_stages (location_id, position, title, description)
  select p_location, x.ord::int, trim(coalesce(x.e ->> 'title', '')), coalesce(x.e ->> 'description', '')
  from jsonb_array_elements(p_stages) with ordinality as x(e, ord);

  insert into location_secrets (location_id, staged)
  values (p_location, coalesce(p_staged, false))
  on conflict (location_id) do update set staged = excluded.staged;
end $$;

revoke execute on function admin_save_stages(uuid, boolean, jsonb) from public, anon;
grant execute on function admin_save_stages(uuid, boolean, jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- volunteer_serve (was 0027): a team starts every mission at its first stage
-- ---------------------------------------------------------------------------------------------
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
  -- a team on its way cannot be served until it has reached and joined the queue
  if v_st.status <> 'reached' then
    raise exception 'That team has not reached your location yet';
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
  -- only the team at the front of the line may be served: A is served, then B, then C
  if exists (
    select 1 from team_location_state o join teams ot on ot.id = o.team_id
    where o.location_id = v_loc.id and o.status = 'reached' and not ot.frozen and o.id <> v_st.id
      and (o.priority = v_st.priority and coalesce(o.queue_pos, 0) < coalesce(v_st.queue_pos, 0))
  ) then
    raise exception 'Serve the team ahead in the queue first';
  end if;
  v_pos := coalesce(v_st.queue_pos, 0);
  update team_location_state
     set status = 'serving', serving_at = now(), queue_pos = v_pos,
         reached_at = coalesce(reached_at, now()), help_requested = false,
         mission_started_at = null, reading_ends_at = null, mission_ends_at = null,
         stage_index = 0,
         updated_at = now()
   where id = v_st.id;
  perform push_notification(v_loc.event_id, 'team', p_team, null, 'info', 'serving',
    'The volunteer is ready for you',
    'Your team is being served. Reveal your challenge to begin.');
end $$;

-- ---------------------------------------------------------------------------------------------
-- volunteer_next_stage: move a served team to its next stage
--   p_from is the stage the volunteer saw (0-based). If the team has already moved on (a double tap,
--   a second phone) nothing changes and the current stage is returned: no error, no second step.
-- ---------------------------------------------------------------------------------------------
create or replace function volunteer_next_stage(p_token uuid, p_team uuid, p_from int)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v volunteers; v_loc locations; v_st team_location_state; v_sec location_secrets;
  v_total int; v_cur int; v_title text;
begin
  v := volunteer_ctx(p_token);
  v_loc := volunteer_live_location(v);
  if p_from is null then
    raise exception 'Say which stage the team is on';
  end if;
  select * into v_st from team_location_state
  where team_id = p_team and location_id = v_loc.id and status = 'serving' for update;
  if not found then
    raise exception 'That team is not being served';
  end if;
  select * into v_sec from location_secrets where location_id = v_loc.id;
  select count(*) into v_total from mission_stages where location_id = v_loc.id;
  if not coalesce(v_sec.staged, false) or v_total = 0 then
    raise exception 'This mission has no stages';
  end if;
  v_cur := least(v_st.stage_index, v_total - 1);

  -- already moved on: report where the team is, change nothing
  if p_from <> v_cur then
    return jsonb_build_object('advanced', false, 'stage_index', v_cur, 'stage_total', v_total);
  end if;
  if v_cur >= v_total - 1 then
    raise exception 'This is the last stage. Mark the stage completed instead';
  end if;
  -- a timed mission's text stays closed until the team reveals it, so there is nothing to move on from
  if coalesce(v_sec.timed, false) and v_st.mission_started_at is null then
    raise exception 'The team has not revealed the mission yet';
  end if;

  update team_location_state
     set stage_index = v_cur + 1, updated_at = now()
   where id = v_st.id;

  select title into v_title from mission_stages
   where location_id = v_loc.id order by position offset v_cur + 1 limit 1;
  perform push_notification(v_loc.event_id, 'team', p_team, null, 'info', 'stage',
    'Stage ' || (v_cur + 2) || ' of ' || v_total || ' is open',
    coalesce(nullif(v_title, ''), 'Your next stage has begun.'));

  return jsonb_build_object('advanced', true, 'stage_index', v_cur + 1, 'stage_total', v_total);
end $$;

grant execute on function volunteer_next_stage(uuid, uuid, int) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- volunteer_complete (was 0019): a staged mission can only be completed from its last stage
-- ---------------------------------------------------------------------------------------------
create or replace function volunteer_complete(p_token uuid, p_team uuid, p_points int, p_sabotage boolean default null)
returns void
language plpgsql security definer set search_path = public as $$
declare v volunteers; v_loc locations; v_st team_location_state; v_rn int; v_name text; v_tasks int; v_de text;
  v_sec location_secrets; v_total int;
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
  -- a staged mission is completed from its last stage only
  select * into v_sec from location_secrets where location_id = v_loc.id;
  if coalesce(v_sec.staged, false) then
    select count(*) into v_total from mission_stages where location_id = v_loc.id;
    if v_total > 0 and least(v_st.stage_index, v_total - 1) < v_total - 1 then
      raise exception 'This mission has stages: the team is on stage % of %. Move it to the last stage before completing',
        least(v_st.stage_index, v_total - 1) + 1, v_total;
    end if;
  end if;
  -- where the Death Eaters have a task, the volunteer must say whether this team was sabotaged
  select count(*) into v_tasks from death_eater_tasks where location_id = v_loc.id;
  if v_tasks > 0 and p_sabotage is null then
    raise exception 'Say whether the Death Eater sabotaged this team';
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
  if v_tasks > 0 and p_sabotage then
    insert into death_eater_sabotages (event_id, team_id, task_id, location_id, marked_by)
    select v_loc.event_id, p_team, d.id, v_loc.id, v.name
    from death_eater_tasks d where d.location_id = v_loc.id
    on conflict (team_id, task_id) do nothing;
    select name into v_de from death_eaters where team_id = p_team;
    perform push_notification(v_loc.event_id, 'admin', p_team, v_loc.id, 'warning', 'sabotage',
      'Death Eater sabotage',
      coalesce(v_de, 'The Death Eater of ' || v_name) || ' sabotaged ' || v_name || ' at ' || v_loc.name || '.');
  end if;
  perform push_notification(v_loc.event_id, 'team', p_team, null, 'happy', 'completed',
    'Stage completed',
    'Well played. ' || p_points || ' points have been awarded to ' || v_name || '.');
  perform activate_pending_freeze(p_team);
end $$;

grant execute on function volunteer_complete(uuid, uuid, int, boolean) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- volunteer_state (was 0027): the location's stage titles and each served team's stage
-- ---------------------------------------------------------------------------------------------
create or replace function volunteer_state(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v volunteers; v_loc locations; v_sec location_secrets; v_cl clusters;
  v_total int; v_staged boolean;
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
  select count(*) into v_total from mission_stages where location_id = v_loc.id;
  v_staged := coalesce(v_sec.staged, false) and v_total > 0;

  return jsonb_build_object(
    'server_now', now(),
    'volunteer', jsonb_build_object('id', v.id, 'name', v.name),
    'location', jsonb_build_object(
      'id', v_loc.id, 'name', v_loc.name, 'map_url', v_loc.map_url,
      'overloaded', v_loc.overloaded, 'cluster_name', v_cl.name,
      'mission_title', v_sec.mission_title, 'mission_details', v_sec.mission_details,
      'expected_minutes', v_sec.expected_minutes, 'max_points', v_sec.max_points,
      'timed', coalesce(v_sec.timed, false),
      'reading_seconds', coalesce(v_sec.reading_seconds, 0),
      'mission_seconds', coalesce(v_sec.mission_seconds, 0),
      'staged', v_staged,
      'stage_titles', case when v_staged then (
          select coalesce(jsonb_agg(ms.title order by ms.position), '[]'::jsonb)
          from mission_stages ms where ms.location_id = v_loc.id) end,
      'death_eater_tasks', coalesce((
        select jsonb_agg(jsonb_build_object('id', d.id, 'title', d.title, 'description', d.description)
                         order by d.created_at, d.title)
        from death_eater_tasks d where d.location_id = v_loc.id), '[]'::jsonb)),
    'teams', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'state_id', s.id, 'team_id', t.id, 'name', t.name, 'status', s.status,
          'queue_pos', s.queue_pos, 'heading_at', s.heading_at, 'reached_at', s.reached_at,
          'serving_at', s.serving_at, 'help_requested', s.help_requested, 'frozen', t.frozen,
          'freeze_until', t.freeze_until, 'priority', s.priority,
          'mission_started_at', s.mission_started_at,
          'reading_ends_at', s.reading_ends_at,
          'mission_ends_at', s.mission_ends_at,
          'stage_index', case when v_staged and s.status = 'serving'
                              then least(s.stage_index, v_total - 1) end,
          'stage_total', case when v_staged and s.status = 'serving' then v_total end,
          'stage_title', (select ms.title from mission_stages ms
                           where v_staged and s.status = 'serving' and ms.location_id = v_loc.id
                           order by ms.position offset greatest(least(s.stage_index, v_total - 1), 0) limit 1),
          'stage_description', (select ms.description from mission_stages ms
                           where v_staged and s.status = 'serving' and ms.location_id = v_loc.id
                           order by ms.position offset greatest(least(s.stage_index, v_total - 1), 0) limit 1),
          'death_eater', (select de.name from death_eaters de where de.team_id = t.id))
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

-- ---------------------------------------------------------------------------------------------
-- player_state (was 0030): the active mission carries its stages, up to the team's current one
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
-- admin_clone_event (was 0030): the stages come along, with the new location ids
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

  -- tasks not yet tied to a location come along too
  insert into death_eater_tasks (event_id, title, description)
  select v_new, title, description from death_eater_tasks where event_id = p_src and location_id is null;
  return v_new;
end $$;

revoke execute on function admin_clone_event(uuid, text) from public, anon;
grant execute on function admin_clone_event(uuid, text) to authenticated;
