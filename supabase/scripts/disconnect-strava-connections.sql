-- Strava: list connected accounts (run in Supabase SQL editor or psql with DB access).
select
  fc.user_id,
  u.email,
  p.display_name,
  fc.status,
  fc.connected_at,
  fc.last_sync_at
from public.fitness_connections fc
join public.profiles p on p.id = fc.user_id
join auth.users u on u.id = fc.user_id
where fc.provider = 'strava'::public.fitness_provider
  and fc.status in ('connected', 'stub')
order by fc.connected_at nulls first, fc.user_id;

-- After outreach, disconnect (requires service_role / SQL editor role that can call delete_fitness_tokens).
-- begin;
-- select public.delete_fitness_tokens(fc.user_id, 'strava'::public.fitness_provider)
-- from public.fitness_connections fc
-- where fc.provider = 'strava'::public.fitness_provider
--   and fc.status in ('connected', 'stub');
--
-- delete from public.fitness_connections fc
-- where fc.provider = 'strava'::public.fitness_provider
--   and fc.status in ('connected', 'stub');
-- commit;