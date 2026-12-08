-- Supabase rejects an UPDATE or DELETE with no WHERE clause when it runs through the API
-- ("UPDATE requires a WHERE clause"). Make live called such a statement; this replaces it.

create or replace function admin_set_active_event(p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  update events set is_active = false where is_active and id is distinct from p_event;
  if p_event is not null then
    update events set is_active = true where id = p_event;
  end if;
  -- Volunteers re-pick their location whenever the live hunt changes.
  update volunteers set location_id = null where location_id is not null;
end $$;
