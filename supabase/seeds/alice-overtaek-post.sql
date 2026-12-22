-- Run against local Supabase only. Add a mix of sessions to Alice's recap
-- without editing existing activities, standings, or frozen results.
do $$
declare
  alice constant uuid := '11111111-1111-4111-8111-111111111111';
  week_start timestamp := date_trunc('week', now() at time zone 'America/New_York');
begin
  if not exists (select 1 from auth.users where id = alice and email = 'alice@example.com') then
    raise exception 'Local Alice fixture account is missing';
  end if;

  insert into public.activities (
    user_id, provider, external_id, category_id, started_at, metric_value, raw_name,
    moving_sec, sport, distance_m, verified, provenance, disposition, compete_key, source_label
  )
  select alice, 'strava', seed.key, c.id, slot.started_at,
    case when v.sport = 'strength' then v.seconds / 60 else v.metres end,
    v.title, v.seconds, v.sport, v.metres, true, 'recorded', 'counted', seed.key, 'Strava'
  from generate_series(-7, 6) as days(day_offset)
  cross join (values
    ('running', 'Morning run', 7, 6100, 2280),
    ('cycling', 'Afternoon ride', 13, 15400, 2820),
    ('strength', 'Strength training', 18, 0, 1560)
  ) as v(sport, title, hour, metres, seconds)
  join public.categories c on c.slug = v.sport
  cross join lateral (select (week_start + make_interval(days => days.day_offset, hours => v.hour))
    at time zone 'America/New_York' as started_at) slot
  cross join lateral (select 'alice-post-' || v.sport || '-' ||
    to_char(slot.started_at at time zone 'America/New_York', 'YYYY-MM-DD') as key) seed
  where slot.started_at + make_interval(secs => v.seconds) < now()
    and (v.sport = 'running' or (days.day_offset + v.hour) % 3 <> 0)
  on conflict (user_id, provider, external_id) do nothing;
end
$$;
