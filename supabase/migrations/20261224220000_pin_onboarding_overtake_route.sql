-- Pin onboarding overtake tutorial to the San Francisco Marathon course instead of rotating weekly.
insert into public.route_surface_assignments (surface_id, route_id, updated_at)
select 'onboarding-overtake', 'marathon-sf-marathon-2026', now()
where exists (select 1 from public.race_routes where id = 'marathon-sf-marathon-2026')
on conflict (surface_id) do update
  set route_id = excluded.route_id,
      updated_at = excluded.updated_at;

create or replace function public.route_surface_course(p_surface_id text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'surfaceId', a.surface_id,
    'routeId', r.id,
    'name', r.name,
    'coordinates', r.coordinates
  )
  from public.route_surface_assignments a
  join public.race_routes r on r.id = a.route_id
  where a.surface_id = p_surface_id;
$$;
