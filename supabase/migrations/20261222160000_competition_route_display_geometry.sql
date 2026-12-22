-- Future frozen snapshots prefer catalog display geometry (matched when active).

create or replace function public.competition_route(p_sport text, p_start timestamptz, p_end timestamptz)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  week_start timestamptz;
  assignment public.weekly_event_venues;
  chosen public.race_routes;
  route_id text;
begin
  if uid is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if p_sport is null or p_sport not in ('running', 'cycling', 'walking', 'strength', 'sleep')
     or p_start is null or p_end is null or p_end <= p_start then
    raise exception 'invalid_competition_route';
  end if;

  if p_sport in ('running', 'cycling', 'walking', 'strength') then
    if not exists (
      select 1 from public.week_fields f
      where f.sport = p_sport and f.wave_start = p_start and f.week_end = p_end
        and uid = any(f.member_ids)
        and (f.crew_id is null or private.is_active_crew_member(f.crew_id))
    ) then raise exception 'field_not_found' using errcode = '42501'; end if;
  else
    if not exists (
      select 1 from public.health_ratings h
      where h.user_id = uid and h.metric = 'sleep' and h.opted_in
    ) then raise exception 'field_not_found' using errcode = '42501'; end if;
  end if;

  select b.starts_at into week_start
  from public.period_bounds('weekly', p_start, null, null, 'America/New_York') b;

  select * into assignment from public.weekly_event_venues
    where weekly_event_venues.period_start = week_start and event_key = p_sport;
  if assignment.route_id is null then
    route_id := private.weekly_event_route_id(week_start, p_sport);
    if route_id is null then raise exception 'competition_route_unavailable'; end if;
    select * into chosen from public.race_routes where id = route_id and is_active;
    if chosen.id is null then raise exception 'competition_route_unavailable'; end if;
    insert into public.weekly_event_venues(
      period_start, event_key, route_id, route_name, route_location, coordinates
    ) values (
      week_start,
      p_sport,
      chosen.id,
      chosen.name,
      chosen.location,
      private.race_route_display_coordinates(
        chosen.coordinates,
        chosen.matched_geometry,
        chosen.active_geometry_source,
        chosen.match_status
      )
    ) on conflict (period_start, event_key) do nothing;
    select * into assignment from public.weekly_event_venues
      where weekly_event_venues.period_start = week_start and event_key = p_sport;
  end if;
  if assignment.route_id is null then raise exception 'competition_route_unavailable'; end if;
  return jsonb_build_object(
    'id', assignment.route_id,
    'name', assignment.route_name,
    'location', assignment.route_location,
    'coordinates', assignment.coordinates,
    'periodStart', p_start,
    'periodEnd', p_end
  );
end;
$$;

create or replace function public.admin_refresh_frozen_route_snapshots(
  p_actor_id uuid,
  p_period_start timestamptz default null,
  p_wave_start timestamptz default null
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  refreshed_event int := 0;
  refreshed_wave int := 0;
begin
  if p_actor_id is null then raise exception 'admin_required' using errcode='42501'; end if;

  update public.weekly_event_venues v
  set coordinates = private.race_route_display_coordinates(
    r.coordinates, r.matched_geometry, r.active_geometry_source, r.match_status
  )
  from public.race_routes r
  where r.id = v.route_id
    and exists (
      select 1 from public.period_bounds('weekly', v.period_start, null, null, 'America/New_York') b
      where b.ends_at > clock_timestamp()
    )
    and (p_period_start is null or v.period_start = p_period_start);

  get diagnostics refreshed_event = row_count;

  update public.weekly_race_routes w
  set coordinates = private.race_route_display_coordinates(
    r.coordinates, r.matched_geometry, r.active_geometry_source, r.match_status
  )
  from public.race_routes r
  where r.id = w.route_id
    and exists (
      select 1 from public.period_bounds('weekly', w.wave_start, null, null, 'America/New_York') b
      where b.ends_at > clock_timestamp()
    )
    and (p_wave_start is null or w.wave_start = p_wave_start);

  get diagnostics refreshed_wave = row_count;

  return jsonb_build_object(
    'weekly_event_venues', refreshed_event,
    'weekly_race_routes', refreshed_wave
  );
end;
$$;

revoke all on function public.admin_refresh_frozen_route_snapshots(uuid, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_refresh_frozen_route_snapshots(uuid, timestamptz, timestamptz) to service_role;