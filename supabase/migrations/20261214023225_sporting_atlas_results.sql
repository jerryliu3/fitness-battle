-- Keep route storage restricted. Expose only the caller's credited race receipts.
create function private.sporting_atlas_results()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with known_destinations(route_id, city, country_code) as (
    values
      ('marin-headlands-loop', 'Sausalito', 'US'),
      ('central-park-loop', 'New York', 'US'),
      ('alpine-chamonix-ridge', 'Chamonix', 'FR'),
      ('marathon-boston-marathon-2026', 'Boston', 'US'),
      ('marathon-chicago-marathon-2025', 'Chicago', 'US'),
      ('marathon-nyrr-nyc-marathon-2026', 'New York', 'US'),
      ('marathon-sf-marathon-2026', 'San Francisco', 'US'),
      ('marathon-toronto-waterfront-marathon-2026', 'Toronto', 'CA')
  ), receipts as (
    select
      r.sport,
      r.period_start as "periodStart",
      r.period_end as "periodEnd",
      r.distance_m as "distanceM",
      r.place,
      r.field_size as "fieldSize",
      snapshot.route_name as "courseName",
      coalesce(destination.city, nullif(btrim(route.location), '')) as city,
      destination.country_code as "countryCode",
      snapshot.coordinates -> 0 as coordinate
    from public.period_results r
    left join public.weekly_race_routes snapshot on snapshot.wave_start = r.period_start
      and exists (
        select 1 from public.week_fields f
        where f.wave_start = r.period_start and f.week_end = r.period_end
          and f.sport = r.sport and f.crew_id is null and r.user_id = any(f.member_ids)
      )
    left join public.race_routes route on route.id = snapshot.route_id
    left join known_destinations destination on destination.route_id = snapshot.route_id
    where r.user_id = (select auth.uid())
      and r.track = 'verified'
      and r.sport in ('running', 'cycling')
      and r.distance_m > 0 and r.distance_m < 'Infinity'::numeric
      and not r.frozen
      and r.period_end <= now() and r.settled_at <= now()
  )
  select coalesce(jsonb_agg(to_jsonb(receipts) order by "periodEnd" desc, sport), '[]'::jsonb)
  from receipts;
$$;

revoke all on function private.sporting_atlas_results() from public, anon, authenticated;
grant execute on function private.sporting_atlas_results() to authenticated;

create function public.sporting_atlas_results()
returns jsonb
language sql stable security invoker set search_path = ''
as $$ select private.sporting_atlas_results(); $$;

revoke all on function public.sporting_atlas_results() from public, anon, authenticated;
grant execute on function public.sporting_atlas_results() to authenticated;
