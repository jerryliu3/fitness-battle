-- The policy runs as the reader. Expose only a check for that reader, not
-- the internal helper that can look up arbitrary athlete IDs.
create function private.current_athlete_can_read_demo_events()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_demo_athlete(auth.uid());
$$;
revoke all on function private.current_athlete_can_read_demo_events() from public, anon;
grant execute on function private.current_athlete_can_read_demo_events() to authenticated;

alter policy special_event_editions_read_published on public.special_event_editions
  using (published and (not demo_only or (select private.current_athlete_can_read_demo_events())));

-- Keep the local side variable distinct from the relay table column.
create or replace function public.set_special_event_relay_legs(p_edition_id uuid, p_crew_id uuid, p_legs jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  now_at timestamptz;
  today_et date;
  edition public.special_event_editions;
  crew_name text; relay_side_id uuid; start_day date; end_day date;
  legs_per_day integer; assignment_mode text; lock_policy text; max_legs integer;
  leg jsonb; l_day date; l_slot integer; l_user uuid; over_cap boolean;
begin
  if uid is null then raise exception 'authentication_required'; end if;
  if not exists (select 1 from public.crew_members where crew_id = p_crew_id and user_id = uid and status = 'active') then
    raise exception 'not_a_crew_member';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('special-event:' || p_edition_id::text, 71001));
  now_at := clock_timestamp();
  today_et := (now_at at time zone 'America/New_York')::date;
  select * into edition from public.special_event_editions
  where id = p_edition_id and published = true and (not demo_only or private.is_demo_athlete(uid));
  if edition.id is null then raise exception 'edition_not_found'; end if;
  if coalesce(edition.config->'scoring'->>'mode', 'total_volume') <> 'relay_handoff' then raise exception 'not_a_relay'; end if;

  assignment_mode := coalesce(edition.config->'scoring'->>'assignmentMode', 'manual');
  if assignment_mode <> 'manual' then raise exception 'relay_random_locked'; end if;

  lock_policy := coalesce(edition.config->'scoring'->>'lockPolicy', 'full_week');
  if (edition.finalized_at is not null or now_at >= edition.starts_at) and lock_policy = 'full_week' then
    raise exception 'relay_lineup_locked';
  end if;

  legs_per_day := least(2, greatest(1, coalesce((edition.config->'scoring'->>'legsPerDay')::integer, 1)));
  max_legs := nullif(edition.config->'scoring'->>'maxLegsPerMember', '')::integer;
  start_day := (edition.starts_at at time zone 'America/New_York')::date;
  end_day := ((edition.ends_at - interval '1 second') at time zone 'America/New_York')::date;

  select name into crew_name from public.crews where id = p_crew_id;
  select id into relay_side_id from public.special_event_sides where edition_id = edition.id and crew_id = p_crew_id limit 1;
  if relay_side_id is null then
    if edition.finalized_at is not null then raise exception 'crew_not_in_edition'; end if;
    insert into public.special_event_sides(edition_id, side_kind, crew_id, display_name)
    values (edition.id, 'crew', p_crew_id, coalesce(crew_name, 'Crew')) returning id into relay_side_id;
  end if;

  if jsonb_typeof(coalesce(p_legs, '[]'::jsonb)) <> 'array' then raise exception 'invalid_legs'; end if;

  delete from public.special_event_relay_legs
  where side_id = relay_side_id
    and locked_at is null and (edition.finalized_at is null or leg_day > today_et);

  for leg in select value from jsonb_array_elements(coalesce(p_legs, '[]'::jsonb)) loop
    l_day := (leg->>'legDay')::date;
    l_slot := coalesce((leg->>'slotIndex')::integer, 1);
    l_user := (leg->>'userId')::uuid;

    if l_day < start_day or l_day > end_day or l_slot < 1 or l_slot > legs_per_day then raise exception 'invalid_leg_slot'; end if;
    if (edition.finalized_at is not null or now_at >= edition.starts_at) and l_day <= today_et then raise exception 'relay_day_locked'; end if;
    if edition.finalized_at is not null then
      if not exists (select 1 from public.special_event_entries where edition_id = edition.id and side_id = relay_side_id and user_id = l_user and status = 'active') then
        raise exception 'member_not_on_roster';
      end if;
    elsif not exists (select 1 from public.crew_members where crew_id = p_crew_id and user_id = l_user and status = 'active') then
      raise exception 'member_not_on_roster';
    end if;

    insert into public.special_event_relay_legs(side_id, leg_day, slot_index, user_id, assigned_by)
    values (relay_side_id, l_day, l_slot, l_user, uid)
    on conflict (side_id, leg_day, slot_index) do update
      set user_id = excluded.user_id, assigned_by = excluded.assigned_by
      where public.special_event_relay_legs.locked_at is null;
  end loop;

  if max_legs is not null then
    select exists (
      select 1 from public.special_event_relay_legs where side_id = relay_side_id
      group by user_id having count(*) > max_legs
    ) into over_cap;
    if over_cap then raise exception 'relay_max_legs_exceeded'; end if;
  end if;

  return jsonb_build_object('sideId', relay_side_id, 'saved', true);
end; $$;
