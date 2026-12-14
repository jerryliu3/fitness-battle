-- Per-event weekly venues: seeded catalog shuffle keyed by Eastern competition week.

create table public.weekly_event_venues (
  period_start timestamptz not null,
  event_key text not null check (
    event_key in ('running', 'cycling', 'walking', 'strength', 'sleep')
  ),
  route_id text not null references public.race_routes(id) on delete restrict,
  route_name text not null,
  route_location text not null default '',
  coordinates jsonb not null,
  created_at timestamptz not null default now(),
  primary key (period_start, event_key)
);
alter table public.weekly_event_venues enable row level security;
revoke all on public.weekly_event_venues from public, anon, authenticated;
grant select on public.weekly_event_venues to service_role;

create function private.hash_string_fnv1a(p_text text)
returns bigint language plpgsql immutable set search_path = '' as $$
declare
  hash bigint := 2166136261;
  i int;
  ch int;
begin
  for i in 1..length(p_text) loop
    ch := ascii(substr(p_text, i, 1));
    hash := (hash # ch) & 4294967295;
    hash := (hash * 16777619) & 4294967295;
  end loop;
  return hash;
end;
$$;
revoke all on function private.hash_string_fnv1a(text) from public, anon, authenticated;
grant execute on function private.hash_string_fnv1a(text) to service_role;

create function private.seeded_unit_interval(p_seed text, p_round int)
returns double precision language sql immutable set search_path = '' as $$
  select ((private.hash_string_fnv1a(p_seed || ':' || p_round::text) % 10000) / 10000.0);
$$;
revoke all on function private.seeded_unit_interval(text, int) from public, anon, authenticated;
grant execute on function private.seeded_unit_interval(text, int) to service_role;

create function private.shuffled_active_route_ids(p_period_start timestamptz)
returns text[] language plpgsql stable set search_path = '' as $$
declare
  ids text[];
  n int;
  i int;
  j int;
  tmp text;
  seed text := floor(extract(epoch from p_period_start) * 1000)::text;
begin
  select coalesce(array_agg(id order by id), '{}') into ids from public.race_routes where is_active;
  n := coalesce(array_length(ids, 1), 0);
  if n = 0 then return '{}'; end if;
  i := n;
  while i > 1 loop
    -- Round index matches `shuffledRaceRouteIds` (0-based Fisher–Yates loop variable).
    j := 1 + floor(private.seeded_unit_interval(seed, i - 1) * i)::int;
    tmp := ids[i];
    ids[i] := ids[j];
    ids[j] := tmp;
    i := i - 1;
  end loop;
  return ids;
end;
$$;
revoke all on function private.shuffled_active_route_ids(timestamptz) from public, anon, authenticated;
grant execute on function private.shuffled_active_route_ids(timestamptz) to service_role;

create function private.weekly_event_route_id(p_period_start timestamptz, p_event_key text)
returns text language plpgsql stable set search_path = '' as $$
declare
  ids text[];
  n int;
  ord int;
begin
  if p_event_key = 'running' then ord := 0;
  elsif p_event_key = 'cycling' then ord := 1;
  elsif p_event_key = 'walking' then ord := 2;
  elsif p_event_key = 'strength' then ord := 3;
  elsif p_event_key = 'sleep' then ord := 4;
  else return null;
  end if;
  ids := private.shuffled_active_route_ids(p_period_start);
  n := coalesce(array_length(ids, 1), 0);
  if n = 0 then return null; end if;
  return ids[1 + (ord % n)];
end;
$$;
revoke all on function private.weekly_event_route_id(timestamptz, text) from public, anon, authenticated;
grant execute on function private.weekly_event_route_id(timestamptz, text) to service_role;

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
      week_start, p_sport, chosen.id, chosen.name, chosen.location, chosen.coordinates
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
revoke all on function public.competition_route(text, timestamptz, timestamptz) from public, anon;
grant execute on function public.competition_route(text, timestamptz, timestamptz) to authenticated;