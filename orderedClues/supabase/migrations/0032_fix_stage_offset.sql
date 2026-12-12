-- 0032: fix "OFFSET must not be negative" in the volunteer dashboard.
-- 0031 looked up a team's current stage with OFFSET least(stage_index, total - 1). For a mission without
-- stages the total is 0, so the offset was -1; Postgres rejects that even when the row would be filtered
-- out, which broke volunteer_state at every location that had a team on the way, waiting or served.
-- The offset is now never below 0. Only volunteer_state is redefined (0031 itself carries the same fix
-- for fresh installs). Grants on volunteer_state are unchanged by create or replace.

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
