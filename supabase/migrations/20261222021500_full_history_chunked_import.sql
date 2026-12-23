-- Support chunked full-history imports (up to 3,000 workouts) while keeping
-- Effort Boost anchored to the 90-day baseline and excluding pre-import
-- historical workouts from crew activity feeds.

alter table public.activities
  add column if not exists history_imported boolean not null default false;

create or replace function public.crew_activity_reads(
  p_crew_id uuid default null,
  p_since timestamptz default null,
  p_before timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 50,
  p_latest_per_member boolean default false
)
returns table (
  activity_id uuid, user_id uuid, display_name text, avatar_url text,
  sport text, started_at timestamptz, distance_m numeric, moving_sec numeric,
  verified boolean, source text, summary_polyline text
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'authentication_required'; end if;
  if p_crew_id is not null and not private.is_active_crew_member(p_crew_id) then
    raise exception 'not_a_member';
  end if;
  return query
    with members as (
      select distinct peer.user_id
      from public.crew_members viewer
      join public.crew_members peer on peer.crew_id = viewer.crew_id
      where viewer.user_id = (select auth.uid()) and viewer.status = 'active'
        and peer.status = 'active'
        and (p_crew_id is null or viewer.crew_id = p_crew_id)
    )
    select a.id, m.user_id, p.display_name, p.avatar_url, a.sport, a.started_at,
      coalesce(a.distance_m, 0), coalesce(a.moving_sec, 0), a.verified,
      coalesce(a.source_label, a.provider::text), a.summary_polyline
    from members m
    join public.profiles p on p.id = m.user_id
    cross join lateral (
      select activity.* from public.activities activity
      where activity.user_id = m.user_id
        and activity.sport in ('running', 'cycling', 'walking', 'strength')
        and activity.started_at <= statement_timestamp()
        and (p_since is null or activity.started_at >= p_since)
        and (p_before is null or activity.started_at < p_before
          or (activity.started_at = p_before and p_before_id is not null and activity.id < p_before_id))
        and activity.disposition = 'counted' and activity.provenance <> 'demo'
        and not coalesce(activity.history_highlight, false)
        and not coalesce(activity.history_imported, false)
        and coalesce(activity.source_label, activity.provider::text) <> 'history'
        and coalesce(activity.compete_key, '') !~ '^(strava-stub-|garmin-stub-|whoop-stub-|oura-stub-|mock-)'
      order by activity.started_at desc, activity.id desc
      limit case when coalesce(p_latest_per_member, false) then 1 else greatest(1, least(coalesce(p_limit, 50), 100)) end
    ) a
    order by a.started_at desc, a.id desc
    limit greatest(1, least(coalesce(p_limit, 50), 100));
end;
$$;

create or replace function public.upsert_fitness_history_batch(
  p_user uuid,
  p_provider public.fitness_provider,
  p_lease uuid,
  p_rows jsonb
)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
  if p_lease is null or p_provider is null then raise exception 'invalid_history_import'; end if;

  if not exists (
    select 1 from public.fitness_history_imports
    where user_id = p_user
      and (
        (provider = p_provider and lease = p_lease and completed_at is null and lease_until > now())
        or (highlight_provider = p_provider and highlight_lease = p_lease and highlight_lease_until > now())
      )
  ) then
    return false;
  end if;

  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    return true;
  end if;

  insert into public.activities (
    user_id, provider, external_id, category_id, started_at, metric_value, moving_sec,
    avg_hr, raw_name, summary_polyline, detailed_polyline, route_replay, route_bounds,
    elevation_gain_m, best_efforts, sport, distance_m, verified, journal_only, history_highlight,
    history_imported, provenance, disposition, disposition_reason, compete_key, source_label
  )
  select p_user, p_provider, r.external_id, r.category_id, r.started_at, r.metric_value,
    r.moving_sec, r.avg_hr, r.raw_name, r.summary_polyline, r.detailed_polyline, r.route_replay,
    r.route_bounds, r.elevation_gain_m, r.best_efforts, r.sport, r.distance_m, r.verified,
    coalesce(r.journal_only, false), coalesce(r.history_highlight, false),
    coalesce(r.history_imported, false),
    r.provenance, r.disposition, r.disposition_reason, r.compete_key, r.source_label
  from jsonb_populate_recordset(null::public.activities, p_rows) r
  on conflict (user_id, provider, external_id) do update
    set best_efforts = coalesce(excluded.best_efforts, public.activities.best_efforts),
        summary_polyline = coalesce(excluded.summary_polyline, public.activities.summary_polyline),
        detailed_polyline = coalesce(excluded.detailed_polyline, public.activities.detailed_polyline),
        route_replay = coalesce(excluded.route_replay, public.activities.route_replay),
        route_bounds = coalesce(excluded.route_bounds, public.activities.route_bounds),
        elevation_gain_m = coalesce(excluded.elevation_gain_m, public.activities.elevation_gain_m),
        history_highlight = case
          when not coalesce(excluded.history_highlight, false) then false
          else public.activities.history_highlight
        end,
        history_imported = public.activities.history_imported and coalesce(excluded.history_imported, false);
  return true;
end $$;

create or replace function public.complete_fitness_history_import(
  p_user uuid,
  p_lease uuid,
  p_daily_health jsonb default '[]'::jsonb
)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  imported public.fitness_history_imports%rowtype;
  oldest timestamptz;
  training_days integer;
  coverage integer := 0;
  award jsonb;
  weekly_volumes jsonb;
  primary_sport text;
  weekly_steps numeric;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;

  update public.fitness_history_imports
  set completed_at = now(),
      last_highlight_sync_at = case when highlight_since is not null then now() else last_highlight_sync_at end,
      lease = null,
      lease_until = null
  where user_id = p_user
    and lease = p_lease
    and completed_at is null
    and lease_until > now()
  returning * into imported;

  if not found then return null; end if;

  select min(a.started_at), count(distinct (a.started_at at time zone 'America/New_York')::date)
  into oldest, training_days
  from public.activities a
  join public.profiles p on p.id = a.user_id and p.primary_sport::text = a.sport::text
  where a.user_id = p_user and a.provider = imported.provider
    and a.disposition = 'counted' and a.provenance = 'recorded' and not a.journal_only
    and not coalesce(a.history_highlight, false)
    and a.started_at < imported.started_at
    and a.started_at >= imported.started_at - make_interval(days => imported.days)
    and case when a.sport::text = 'strength' then a.moving_sec > 0 else a.distance_m > 0 end;

  select p.primary_sport::text into primary_sport from public.profiles p where p.id = p_user;
  if primary_sport = 'walking' then
    select min(day)::timestamp at time zone 'America/New_York', count(distinct day)
    into oldest, training_days
    from jsonb_to_recordset(coalesce(p_daily_health, '[]'::jsonb)) as days(day date, steps numeric)
    where steps > 0
      and day >= (imported.started_at at time zone 'America/New_York')::date - imported.days
      and day < (imported.started_at at time zone 'America/New_York')::date;
  end if;

  if training_days >= 2 then
    coverage := least(imported.days, 90, ceil(extract(epoch from (imported.started_at - oldest)) / 86400)::integer);
    if coverage >= imported.days - 7 then coverage := imported.days; end if;
  end if;

  if coverage > 0 then
    select jsonb_object_agg(sport, weekly_volume) into weekly_volumes
    from (
      select a.sport::text as sport,
        sum(case when a.sport::text = 'strength' then a.moving_sec else a.distance_m end)
          * 7.0 / coverage as weekly_volume
      from public.activities a
      where a.user_id = p_user and a.provider = imported.provider
        and a.disposition = 'counted' and a.provenance = 'recorded' and not a.journal_only
        and not coalesce(a.history_highlight, false)
        and a.started_at < imported.started_at
        and a.started_at >= imported.started_at - make_interval(days => coverage)
        and a.sport::text in ('running', 'cycling', 'strength')
      group by a.sport
    ) as volumes;

    select sum(steps) * 7.0 / coverage into weekly_steps
    from (
      select day, max(steps) as steps
      from jsonb_to_recordset(coalesce(p_daily_health, '[]'::jsonb)) as days(day date, steps numeric)
      where steps > 0
        and day >= (imported.started_at at time zone 'America/New_York')::date - coverage
        and day < (imported.started_at at time zone 'America/New_York')::date
      group by day
    ) as daily;

    if weekly_steps > 0 then
      weekly_volumes := coalesce(weekly_volumes, '{}'::jsonb) || jsonb_build_object('walking', weekly_steps);
    end if;
  end if;

  award := jsonb_build_object(
    'coveredHistoryDays', coverage,
    'primarySport', primary_sport,
    'weeklyVolumes', coalesce(weekly_volumes, '{}'::jsonb),
    'multiplier', 1 + 2 * coverage / 90.0,
    'startsAt', imported.completed_at,
    'boostEndsAt', imported.completed_at + interval '720 hours'
  );
  update public.fitness_history_imports set effort_boost = award where user_id = p_user;
  return award;
end $$;

revoke all on function public.upsert_fitness_history_batch(uuid, public.fitness_provider, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.complete_fitness_history_import(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.upsert_fitness_history_batch(uuid, public.fitness_provider, uuid, jsonb) to service_role;
grant execute on function public.complete_fitness_history_import(uuid, uuid, jsonb) to service_role;
