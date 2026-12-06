-- Add PB/highlight archive support:
-- 1. Expand personal_record_attempts to include 1mi/50k/100k running, longest_distance, and longest_duration.
-- 2. Isolate history_highlight activities from Effort Boost, Effort Score, battles, and crew feeds.
-- 3. Allow repeatable highlight-only syncs after the one-time 90-day baseline import.

alter table public.activities
  add column if not exists history_highlight boolean not null default false;

alter table public.personal_record_attempts
  add column if not exists record_value numeric;

alter table public.personal_record_attempts
  drop constraint if exists personal_record_attempts_sport_check;

alter table public.personal_record_attempts
  add constraint personal_record_attempts_sport_check
  check (sport in ('running', 'cycling', 'walking', 'strength'));

create or replace function private.capture_record_attempt()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.personal_record_attempts where activity_id = new.id;
  if new.sport not in ('running', 'cycling', 'walking', 'strength')
    or new.moving_sec <= 0
    or new.disposition <> 'counted'
    or coalesce(new.journal_only, false)
    or new.provenance = 'demo'
    or (new.provenance = 'manual' and new.sport <> 'strength')
    or coalesce(new.source_label, new.provider::text) = 'history'
    or coalesce(new.compete_key, '') ~ '^(strava-stub-|garmin-stub-|whoop-stub-|oura-stub-|mock-)' then
    return new;
  end if;

  -- Benchmark time PBs (explicit best_efforts splits or [+0%, +5%] tight band).
  insert into public.personal_record_attempts (
    activity_id, user_id, activity_key, sport, distance_id, started_at, seconds, record_value, source, verified
  )
  select
    new.id,
    new.user_id,
    coalesce(new.compete_key, new.provider::text || '-' || new.external_id),
    new.sport,
    d.id,
    new.started_at,
    case
      when new.best_efforts is not null
        and (new.best_efforts ->> d.id) ~ '^[0-9]+(\.[0-9]+)?$'
        and (new.best_efforts ->> d.id)::numeric > 0
        and new.distance_m >= d.meters * 0.99
      then (new.best_efforts ->> d.id)::numeric
      else round(new.moving_sec * (d.meters / new.distance_m))
    end,
    case
      when new.best_efforts is not null
        and (new.best_efforts ->> d.id) ~ '^[0-9]+(\.[0-9]+)?$'
        and (new.best_efforts ->> d.id)::numeric > 0
        and new.distance_m >= d.meters * 0.99
      then (new.best_efforts ->> d.id)::numeric
      else round(new.moving_sec * (d.meters / new.distance_m))
    end,
    case when new.provenance = 'recorded' then coalesce(new.source_label, new.provider::text) else new.provenance end,
    new.verified and new.provenance = 'recorded'
  from (values
    ('running', '1k', 1000::numeric),
    ('running', '1mi', 1609.344::numeric),
    ('running', '5k', 5000::numeric),
    ('running', '10k', 10000::numeric),
    ('running', 'half', 21097.5::numeric),
    ('running', 'marathon', 42195::numeric),
    ('running', '50k', 50000::numeric),
    ('running', '100k', 100000::numeric),
    ('cycling', '10k', 10000::numeric),
    ('cycling', '50k', 50000::numeric),
    ('cycling', '100k', 100000::numeric),
    ('cycling', '150k', 150000::numeric),
    ('cycling', '180k', 180000::numeric)
  ) d(sport, id, meters)
  where d.sport = new.sport
    and (
      (
        new.best_efforts is not null
        and (new.best_efforts ->> d.id) ~ '^[0-9]+(\.[0-9]+)?$'
        and (new.best_efforts ->> d.id)::numeric > 0
        and new.distance_m >= d.meters * 0.99
      )
      or (new.distance_m >= d.meters and new.distance_m <= d.meters * 1.05)
    );

  -- Longest distance record (GPS sports).
  if new.sport in ('running', 'cycling', 'walking') and coalesce(new.distance_m, 0) > 0 then
    insert into public.personal_record_attempts (
      activity_id, user_id, activity_key, sport, distance_id, started_at, seconds, record_value, source, verified
    )
    values (
      new.id,
      new.user_id,
      coalesce(new.compete_key, new.provider::text || '-' || new.external_id),
      new.sport,
      'longest_distance',
      new.started_at,
      round(new.moving_sec),
      round(new.distance_m),
      case when new.provenance = 'recorded' then coalesce(new.source_label, new.provider::text) else new.provenance end,
      new.verified and new.provenance = 'recorded'
    );
  end if;

  -- Longest duration record (all sports).
  insert into public.personal_record_attempts (
    activity_id, user_id, activity_key, sport, distance_id, started_at, seconds, record_value, source, verified
  )
  values (
    new.id,
    new.user_id,
    coalesce(new.compete_key, new.provider::text || '-' || new.external_id),
    new.sport,
    'longest_duration',
    new.started_at,
    round(new.moving_sec),
    round(new.moving_sec),
    case when new.provenance = 'recorded' then coalesce(new.source_label, new.provider::text) else new.provenance end,
    new.verified and new.provenance = 'recorded'
  );

  return new;
end; $$;

drop trigger if exists capture_personal_record on public.activities;
create trigger capture_personal_record
  after insert or update of sport, started_at, distance_m, moving_sec, verified, provenance, disposition, journal_only, source_label, compete_key, best_efforts
  on public.activities
  for each row execute function private.capture_record_attempt();

-- Recompute personal_record_attempts for existing activities with new distances + distance/duration records.
update public.activities
set distance_m = distance_m
where sport in ('running', 'cycling', 'walking', 'strength') and moving_sec > 0;

-- Isolate history_highlight activities from competition scoring, battle standings, and crew feeds.
create or replace function private.competition_activity_rows_snapshot(p_sport text, p_start timestamptz, p_end timestamptz, p_owner uuid default null)
returns setof public.activities
language sql volatile security definer set search_path = '' as $$
with latest as (
    select distinct on (owner_id, record_key) * from private.competition_fact_versions
    where kind = 'activity' and (p_owner is null or owner_id = p_owner) and accepted_at < least(p_end, clock_timestamp())
    order by owner_id, record_key, accepted_at desc, version desc
  ) select a.* from latest v cross join lateral jsonb_populate_record(null::public.activities, v.fact) a
    where not v.deleted
      and not coalesce(a.history_highlight, false)
      and a.sport = p_sport
      and a.started_at >= p_start
      and a.started_at < p_end
      and a.started_at <= clock_timestamp();
$$;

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
        and coalesce(activity.source_label, activity.provider::text) <> 'history'
        and coalesce(activity.compete_key, '') !~ '^(strava-stub-|garmin-stub-|whoop-stub-|oura-stub-|mock-)'
      order by activity.started_at desc, activity.id desc
      limit case when coalesce(p_latest_per_member, false) then 1 else greatest(1, least(coalesce(p_limit, 50), 100)) end
    ) a
    order by a.started_at desc, a.id desc
    limit greatest(1, least(coalesce(p_limit, 50), 100));
end;
$$;

create or replace function public.recompute_battle_standings_internal(p_battle_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_battle public.battles;
  v_period public.periods;
  v_category public.categories;
  v_updated integer := 0;
begin
  select * into v_battle from public.battles where id = p_battle_id;
  if not found then
    raise exception using errcode = '22023', message = 'battle_not_found';
  end if;

  v_period := public.ensure_current_period(p_battle_id);
  select * into v_category from public.categories where id = v_battle.category_id;

  update public.standings s
  set
    score = coalesce((
      select sum(a.metric_value)
      from public.activities a
      where a.user_id = s.user_id
        and a.category_id = v_category.id
        and not coalesce(a.history_highlight, false)
        and a.started_at >= v_period.starts_at
        and a.started_at < v_period.ends_at
    ), 0),
    updated_at = now()
  where s.period_id = v_period.id;

  get diagnostics v_updated = row_count;
  return v_updated;
end;
$$;

-- Extend fitness_history_imports for lookback highlights + repeatable highlight-only syncs.
alter table public.fitness_history_imports
  add column if not exists highlight_since timestamptz,
  add column if not exists highlight_lease uuid,
  add column if not exists highlight_lease_until timestamptz,
  add column if not exists highlight_provider public.fitness_provider,
  add column if not exists highlight_started_at timestamptz,
  add column if not exists last_highlight_sync_at timestamptz;

grant select (last_highlight_sync_at) on public.fitness_history_imports to authenticated;

create or replace function public.set_fitness_history_highlight_since(p_user uuid, p_lease uuid, p_highlight_since timestamptz)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
  update public.fitness_history_imports
  set highlight_since = p_highlight_since
  where user_id = p_user and lease = p_lease and completed_at is null and lease_until > now();
  return found;
end $$;

create or replace function public.claim_fitness_history_highlights(
  p_user uuid,
  p_provider public.fitness_provider,
  p_since timestamptz,
  p_lease uuid
)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare r public.fitness_history_imports;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
  if p_lease is null or p_since is null or p_provider is null
    or p_provider not in ('apple_health', 'google_health', 'strava', 'whoop', 'oura') then
    raise exception 'invalid_history_import';
  end if;
  insert into public.fitness_history_imports(user_id) values(p_user) on conflict do nothing;
  select * into r from public.fitness_history_imports where user_id = p_user for update;
  if r.highlight_lease_until > now() then return false; end if;
  update public.fitness_history_imports
  set highlight_provider = p_provider,
      highlight_since = p_since,
      highlight_started_at = now(),
      highlight_lease = p_lease,
      highlight_lease_until = now() + interval '30 minutes'
  where user_id = p_user;
  return true;
end $$;

create or replace function public.finish_fitness_history_highlights(p_user uuid, p_lease uuid, p_success boolean)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
  update public.fitness_history_imports
  set last_highlight_sync_at = case when p_success then now() else last_highlight_sync_at end,
      highlight_lease = null,
      highlight_lease_until = null
  where user_id = p_user and highlight_lease = p_lease;
  return found;
end $$;

create or replace function public.confirm_fitness_history_review(p_user uuid, p_lease uuid, p_rows jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  review_provider public.fitness_provider;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
  update public.fitness_history_imports
  set completed_at = now(),
      last_highlight_sync_at = case when highlight_since is not null then now() else last_highlight_sync_at end,
      lease = null,
      lease_until = null
  where user_id = p_user and lease = p_lease
    and completed_at is null and lease_until > now() and review_samples is not null
  returning provider into review_provider;
  if not found then return false; end if;

  insert into public.activities (
    user_id, provider, external_id, category_id, started_at, metric_value, moving_sec,
    avg_hr, raw_name, summary_polyline, detailed_polyline, route_replay, route_bounds,
    elevation_gain_m, best_efforts, sport, distance_m, verified, journal_only, history_highlight,
    provenance, disposition, disposition_reason, compete_key, source_label
  )
  select p_user, review_provider, r.external_id, r.category_id, r.started_at, r.metric_value,
    r.moving_sec, r.avg_hr, r.raw_name, r.summary_polyline, r.detailed_polyline, r.route_replay,
    r.route_bounds, r.elevation_gain_m, r.best_efforts, r.sport, r.distance_m, r.verified,
    coalesce(r.journal_only, false), coalesce(r.history_highlight, false),
    r.provenance, r.disposition, r.disposition_reason, r.compete_key, r.source_label
  from jsonb_populate_recordset(null::public.activities, p_rows) r
  on conflict (user_id, provider, external_id) do update
    set best_efforts = coalesce(excluded.best_efforts, public.activities.best_efforts),
        summary_polyline = coalesce(excluded.summary_polyline, public.activities.summary_polyline),
        detailed_polyline = coalesce(excluded.detailed_polyline, public.activities.detailed_polyline),
        route_replay = coalesce(excluded.route_replay, public.activities.route_replay),
        route_bounds = coalesce(excluded.route_bounds, public.activities.route_bounds),
        elevation_gain_m = coalesce(excluded.elevation_gain_m, public.activities.elevation_gain_m);
  return true;
end $$;

create or replace function public.confirm_fitness_history_with_boost(p_user uuid, p_lease uuid, p_rows jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  imported public.fitness_history_imports%rowtype;
  oldest timestamptz;
  training_days integer;
  coverage integer := 0;
  award jsonb;
  weekly_volumes jsonb;
  primary_sport text;
  staged_steps jsonb;
  weekly_steps numeric;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
  select review_samples->'dailyHealth' into staged_steps
  from public.fitness_history_imports
  where user_id = p_user and lease = p_lease;
  if not public.confirm_fitness_history_review(p_user, p_lease, p_rows) then return null; end if;

  select * into strict imported from public.fitness_history_imports where user_id = p_user;
  select min(a.started_at), count(distinct (a.started_at at time zone 'America/New_York')::date)
  into oldest, training_days
  from public.activities a
  join public.profiles p on p.id = a.user_id and p.primary_sport::text = a.sport::text
  where a.user_id = p_user and a.provider = imported.provider
    and a.external_id in (select row->>'external_id' from jsonb_array_elements(p_rows) as selected(row))
    and a.disposition = 'counted' and a.provenance = 'recorded' and not a.journal_only
    and not coalesce(a.history_highlight, false)
    and a.started_at < imported.started_at
    and a.started_at >= imported.started_at - make_interval(days => imported.days)
    and case when a.sport::text = 'strength' then a.moving_sec > 0 else a.distance_m > 0 end;

  select p.primary_sport::text into primary_sport from public.profiles p where p.id = p_user;
  if primary_sport = 'walking' then
    select min(day)::timestamp at time zone 'America/New_York', count(distinct day)
    into oldest, training_days
    from jsonb_to_recordset(coalesce(staged_steps, '[]'::jsonb)) as days(day date, steps numeric)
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
        and a.external_id in (select row->>'external_id' from jsonb_array_elements(p_rows) as selected(row))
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
      from jsonb_to_recordset(coalesce(staged_steps, '[]'::jsonb)) as days(day date, steps numeric)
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

create or replace function public.persist_highlight_activities(
  p_user uuid,
  p_provider public.fitness_provider,
  p_lease uuid,
  p_rows jsonb
)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
  update public.fitness_history_imports
  set last_highlight_sync_at = now(),
      highlight_lease = null,
      highlight_lease_until = null
  where user_id = p_user
    and highlight_lease = p_lease
    and highlight_provider = p_provider
    and highlight_lease_until > now();
  if not found then return false; end if;

  insert into public.activities (
    user_id, provider, external_id, category_id, started_at, metric_value, moving_sec,
    avg_hr, raw_name, summary_polyline, detailed_polyline, route_replay, route_bounds,
    elevation_gain_m, best_efforts, sport, distance_m, verified, journal_only, history_highlight,
    provenance, disposition, disposition_reason, compete_key, source_label
  )
  select p_user, p_provider, r.external_id, r.category_id, r.started_at, r.metric_value,
    r.moving_sec, r.avg_hr, r.raw_name, r.summary_polyline, r.detailed_polyline, r.route_replay,
    r.route_bounds, r.elevation_gain_m, r.best_efforts, r.sport, r.distance_m, r.verified,
    coalesce(r.journal_only, false), true,
    r.provenance, r.disposition, r.disposition_reason, r.compete_key, r.source_label
  from jsonb_populate_recordset(null::public.activities, p_rows) r
  on conflict (user_id, provider, external_id) do update
    set best_efforts = coalesce(excluded.best_efforts, public.activities.best_efforts),
        summary_polyline = coalesce(excluded.summary_polyline, public.activities.summary_polyline),
        detailed_polyline = coalesce(excluded.detailed_polyline, public.activities.detailed_polyline),
        route_replay = coalesce(excluded.route_replay, public.activities.route_replay),
        route_bounds = coalesce(excluded.route_bounds, public.activities.route_bounds),
        elevation_gain_m = coalesce(excluded.elevation_gain_m, public.activities.elevation_gain_m);
  return true;
end $$;

revoke all on function public.set_fitness_history_highlight_since(uuid, uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.claim_fitness_history_highlights(uuid, public.fitness_provider, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.finish_fitness_history_highlights(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function public.persist_highlight_activities(uuid, public.fitness_provider, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.set_fitness_history_highlight_since(uuid, uuid, timestamptz) to service_role;
grant execute on function public.claim_fitness_history_highlights(uuid, public.fitness_provider, timestamptz, uuid) to service_role;
grant execute on function public.finish_fitness_history_highlights(uuid, uuid, boolean) to service_role;
grant execute on function public.persist_highlight_activities(uuid, public.fitness_provider, uuid, jsonb) to service_role;
