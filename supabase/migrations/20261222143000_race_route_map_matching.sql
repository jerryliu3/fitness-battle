-- Non-destructive map matching metadata on catalog routes. Raw `coordinates` stay immutable
-- except through explicit admin saves; matched output lives alongside QA fields.

alter table public.race_routes
  add column if not exists matched_geometry jsonb,
  add column if not exists matched_distance_m double precision,
  add column if not exists match_provider text,
  add column if not exists match_mode text,
  add column if not exists match_status text not null default 'pending',
  add column if not exists match_metrics jsonb,
  add column if not exists active_geometry_source text not null default 'raw',
  add column if not exists matched_at timestamptz;

alter table public.race_routes
  add constraint race_routes_match_status_check
    check (match_status in ('pending', 'matched', 'flagged', 'failed')),
  add constraint race_routes_active_geometry_source_check
    check (active_geometry_source in ('raw', 'matched')),
  add constraint race_routes_active_geometry_requires_matched
    check (active_geometry_source <> 'matched' or match_status = 'matched'),
  add constraint race_routes_matched_geometry_valid
    check (
      matched_geometry is null
      or private.valid_race_route_coordinates(matched_geometry)
    );

create or replace function private.race_route_display_coordinates(
  p_coordinates jsonb,
  p_matched_geometry jsonb,
  p_active_geometry_source text,
  p_match_status text
) returns jsonb
language sql immutable
set search_path = ''
as $$
  select case
    when p_active_geometry_source = 'matched'
      and p_match_status = 'matched'
      and p_matched_geometry is not null
      and private.valid_race_route_coordinates(p_matched_geometry)
    then p_matched_geometry
    else p_coordinates
  end;
$$;

revoke all on function private.race_route_display_coordinates(jsonb, jsonb, text, text) from public, anon, authenticated;
grant execute on function private.race_route_display_coordinates(jsonb, jsonb, text, text) to service_role;

create or replace function public.admin_save_race_route(
  p_actor_id uuid, p_route_id text, p_name text, p_location text,
  p_coordinates jsonb, p_is_active boolean, p_expected_updated_at timestamptz
) returns public.race_routes
language plpgsql security invoker set search_path = '' as $$
declare previous public.race_routes; saved public.race_routes;
        geometry_changed boolean;
begin
  if p_actor_id is null then raise exception 'admin_required' using errcode='42501'; end if;
  select * into previous from public.race_routes where id=p_route_id for update;
  if found then
    if p_expected_updated_at is null or previous.updated_at is distinct from p_expected_updated_at then
      raise exception 'route_changed_reload' using errcode='40001';
    end if;
    geometry_changed := previous.coordinates is distinct from p_coordinates;
    update public.race_routes set
      name=p_name,
      location=p_location,
      coordinates=p_coordinates,
      is_active=p_is_active,
      updated_at=clock_timestamp(),
      match_status = case when geometry_changed then 'pending' else match_status end,
      matched_geometry = case when geometry_changed then null else matched_geometry end,
      matched_distance_m = case when geometry_changed then null else matched_distance_m end,
      match_provider = case when geometry_changed then null else match_provider end,
      match_mode = case when geometry_changed then null else match_mode end,
      match_metrics = case when geometry_changed then null else match_metrics end,
      active_geometry_source = case when geometry_changed then 'raw' else active_geometry_source end,
      matched_at = case when geometry_changed then null else matched_at end
    where id=p_route_id returning * into saved;
  else
    if p_expected_updated_at is not null then raise exception 'route_changed_reload' using errcode='40001'; end if;
    insert into public.race_routes(
      id, name, location, coordinates, is_active,
      match_status, active_geometry_source
    ) values (
      p_route_id, p_name, p_location, p_coordinates, p_is_active,
      'pending', 'raw'
    ) returning * into saved;
  end if;
  insert into public.admin_race_route_actions(actor_id,route_id,before_route,after_route)
    values(p_actor_id,saved.id,case when previous.id is null then null else to_jsonb(previous) end,to_jsonb(saved));
  return saved;
end;
$$;

create or replace function public.admin_assign_weekly_race_route(
  p_actor_id uuid,
  p_wave_start timestamptz,
  p_route_id text
) returns public.weekly_race_routes
language plpgsql security invoker set search_path = '' as $$
declare chosen public.race_routes; saved public.weekly_race_routes;
        display_coords jsonb;
begin
  if p_actor_id is null then raise exception 'admin_required' using errcode='42501'; end if;
  if p_wave_start is null or p_route_id is null then raise exception 'invalid_assignment'; end if;
  if p_wave_start <= clock_timestamp() then
    raise exception 'competition_already_started' using errcode = '40001';
  end if;
  select * into chosen from public.race_routes where id = p_route_id;
  if chosen.id is null then raise exception 'route_not_found' using errcode = '23503'; end if;
  display_coords := private.race_route_display_coordinates(
    chosen.coordinates, chosen.matched_geometry, chosen.active_geometry_source, chosen.match_status
  );
  insert into public.weekly_race_routes(wave_start, route_id, route_name, coordinates)
    values (p_wave_start, chosen.id, chosen.name, display_coords)
  on conflict (wave_start) do update set
    route_id = excluded.route_id,
    route_name = excluded.route_name,
    coordinates = excluded.coordinates
  where public.weekly_race_routes.wave_start > clock_timestamp()
  returning * into saved;
  if saved.wave_start is null then raise exception 'competition_already_started' using errcode = '40001'; end if;
  return saved;
end;
$$;