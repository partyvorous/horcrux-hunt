-- Standings reveal shows a team only its own place (for example "3rd of 8"). Other teams' names
-- and scores stay hidden. The Snatch power's two-second peek is the one exception, by design.

create or replace function player_reveal_standing(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_team teams; v_ev events; v_cl clusters;
begin
  v_team := lock_team(p_token);
  perform assert_not_frozen(v_team);
  select * into v_ev from events where id = v_team.event_id;
  select * into v_cl from clusters where event_id = v_ev.id and is_active;
  if not found or v_cl.position <> coalesce((v_ev.settings ->> 'standing_cluster_position')::int, 1) then
    raise exception 'Standings can only be revealed during Cluster %',
      coalesce((v_ev.settings ->> 'standing_cluster_position')::int, 1);
  end if;
  if v_team.standing_used >= coalesce((v_ev.settings ->> 'standing_max_uses')::int, 2) then
    raise exception 'Your team has used all its standing reveals';
  end if;
  update teams set standing_used = standing_used + 1 where id = v_team.id;
  -- a team only ever learns its own place, never anyone else's name or score
  return (
    select jsonb_build_object('rank', q.rn, 'total', q.total, 'points', q.points)
    from (
      select s.team_id, s.points,
             rank() over (order by s.points desc) as rn,
             count(*) over () as total
      from team_standings s
      where s.event_id = v_team.event_id
    ) q
    where q.team_id = v_team.id);
end $$;
