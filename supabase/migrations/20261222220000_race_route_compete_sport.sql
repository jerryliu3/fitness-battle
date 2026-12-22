-- Split weekly venue shuffle pools by sport (running vs cycling).

alter table public.race_routes
  add column if not exists compete_sport text not null default 'running'
    check (compete_sport in ('running', 'cycling'));

update public.race_routes
  set compete_sport = 'running'
  where compete_sport is distinct from 'running';

create or replace function private.weekly_event_compete_sport(p_event_key text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_event_key in ('running', 'walking', 'strength') then 'running'
    when p_event_key = 'cycling' then 'cycling'
    else null
  end;
$$;

drop function if exists private.shuffled_active_route_ids(timestamptz);

create or replace function private.shuffled_active_route_ids(
  p_period_start timestamptz,
  p_compete_sport text
)
returns text[] language plpgsql stable set search_path = '' as $$
declare
  ids text[];
  n int;
  i int;
  j int;
  tmp text;
  seed text := floor(extract(epoch from p_period_start) * 1000)::text;
begin
  if p_compete_sport is null then return '{}'; end if;
  select coalesce(array_agg(id order by id), '{}') into ids
  from public.race_routes
  where is_active and compete_sport = p_compete_sport;
  n := coalesce(array_length(ids, 1), 0);
  if n = 0 then return '{}'; end if;
  i := n;
  while i > 1 loop
    j := 1 + floor(private.seeded_unit_interval(seed, i - 1) * i)::int;
    tmp := ids[i];
    ids[i] := ids[j];
    ids[j] := tmp;
    i := i - 1;
  end loop;
  return ids;
end;
$$;
revoke all on function private.shuffled_active_route_ids(timestamptz, text) from public, anon, authenticated;
grant execute on function private.shuffled_active_route_ids(timestamptz, text) to service_role;

create or replace function private.weekly_event_route_id(p_period_start timestamptz, p_event_key text)
returns text language plpgsql stable set search_path = '' as $$
declare
  ids text[];
  n int;
  ord int;
  sport text := private.weekly_event_compete_sport(p_event_key);
begin
  if sport is null then return null; end if;
  if p_event_key = 'running' then ord := 0;
  elsif p_event_key = 'cycling' then ord := 1;
  elsif p_event_key = 'walking' then ord := 2;
  elsif p_event_key = 'strength' then ord := 3;
  elsif p_event_key = 'sleep' then ord := 4;
  else return null;
  end if;
  ids := private.shuffled_active_route_ids(p_period_start, sport);
  n := coalesce(array_length(ids, 1), 0);
  if n = 0 then return null; end if;
  return ids[1 + (ord % n)];
end;
$$;

create or replace function public.competition_route(p_sport text, p_start timestamptz, p_end timestamptz)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  week_start timestamptz;
  assignment public.weekly_event_venues;
  chosen public.race_routes;
  route_id text;
  display_coords jsonb;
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
    display_coords := private.race_route_display_coordinates(
      chosen.coordinates, chosen.matched_geometry, chosen.active_geometry_source, chosen.match_status
    );
    insert into public.weekly_event_venues(
      period_start, event_key, route_id, route_name, route_location, coordinates
    ) values (
      week_start, p_sport, chosen.id, chosen.name, chosen.location, display_coords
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
      id, name, location, coordinates, is_active, compete_sport,
      match_status, active_geometry_source
    ) values (
      p_route_id, p_name, p_location, p_coordinates, p_is_active,
      case
        when p_route_id like 'event-cycling-%' then 'cycling'
        else 'running'
      end,
      'pending', 'raw'
    ) returning * into saved;
  end if;
  insert into public.admin_race_route_actions(actor_id,route_id,before_route,after_route)
    values(p_actor_id,saved.id,case when previous.id is null then null else to_jsonb(previous) end,to_jsonb(saved));
  return saved;
end;
$$;