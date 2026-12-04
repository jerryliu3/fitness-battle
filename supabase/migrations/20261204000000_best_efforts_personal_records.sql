-- Support explicit telemetry/provider best-effort splits and tight-band [+0%, +5%]
-- average-pace scaling when only whole-session metrics are available.

alter table public.activities
  add column if not exists best_efforts jsonb;

alter table public.activities
  drop constraint if exists activities_best_efforts_object;

alter table public.activities
  add constraint activities_best_efforts_object
  check (best_efforts is null or jsonb_typeof(best_efforts) = 'object');

create or replace function private.preserve_garmin_route()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.provider = new.provider then
    new.best_efforts = coalesce(new.best_efforts, old.best_efforts);
  end if;
  if old.provider = 'garmin' and new.provider = 'garmin' then
    new.summary_polyline = coalesce(new.summary_polyline, old.summary_polyline);
    new.detailed_polyline = coalesce(new.detailed_polyline, old.detailed_polyline);
    new.route_bounds = coalesce(new.route_bounds, old.route_bounds);
    new.route_replay = coalesce(new.route_replay, old.route_replay);
    new.elevation_gain_m = coalesce(new.elevation_gain_m, old.elevation_gain_m);
  elsif old.provider = 'strava' and new.provider = 'strava' then
    new.detailed_polyline = coalesce(new.detailed_polyline, old.detailed_polyline);
    new.route_bounds = coalesce(new.route_bounds, old.route_bounds);
    new.route_replay = coalesce(new.route_replay, old.route_replay);
    new.elevation_gain_m = coalesce(new.elevation_gain_m, old.elevation_gain_m);
  end if;
  return new;
end $$;

create or replace function public.confirm_fitness_history_review(p_user uuid, p_lease uuid, p_rows jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  review_provider public.fitness_provider;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
  update public.fitness_history_imports
  set completed_at = now(), lease = null, lease_until = null
  where user_id = p_user and lease = p_lease
    and completed_at is null and lease_until > now() and review_samples is not null
  returning provider into review_provider;
  if not found then return false; end if;

  insert into public.activities (
    user_id, provider, external_id, category_id, started_at, metric_value, moving_sec,
    avg_hr, raw_name, summary_polyline, detailed_polyline, route_replay, route_bounds,
    elevation_gain_m, best_efforts, sport, distance_m, verified, journal_only, provenance,
    disposition, disposition_reason, compete_key, source_label
  )
  select p_user, review_provider, r.external_id, r.category_id, r.started_at, r.metric_value,
    r.moving_sec, r.avg_hr, r.raw_name, r.summary_polyline, r.detailed_polyline, r.route_replay,
    r.route_bounds, r.elevation_gain_m, r.best_efforts, r.sport, r.distance_m, r.verified, r.journal_only,
    r.provenance, r.disposition, r.disposition_reason, r.compete_key, r.source_label
  from jsonb_populate_recordset(null::public.activities, p_rows) r
  on conflict (user_id, provider, external_id) do nothing;
  return true;
end $$;

create or replace function private.capture_record_attempt()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.personal_record_attempts where activity_id = new.id;
  if new.sport not in ('running', 'cycling')
    or new.moving_sec <= 0
    or new.disposition <> 'counted'
    or new.provenance = 'demo'
    or coalesce(new.source_label, new.provider::text) = 'history'
    or coalesce(new.compete_key, '') ~ '^(strava-stub-|garmin-stub-|whoop-stub-|oura-stub-|mock-)' then
    return new;
  end if;

  insert into public.personal_record_attempts (
    activity_id, user_id, activity_key, sport, distance_id, started_at, seconds, source, verified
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
    case when new.provenance = 'recorded' then coalesce(new.source_label, new.provider::text) else new.provenance end,
    new.verified and new.provenance = 'recorded'
  from (values
    ('running', '1k', 1000::numeric),
    ('running', '5k', 5000::numeric),
    ('running', '10k', 10000::numeric),
    ('running', 'half', 21097.5::numeric),
    ('running', 'marathon', 42195::numeric),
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

  return new;
end; $$;

drop trigger if exists capture_personal_record on public.activities;
create trigger capture_personal_record
  after insert or update of sport, started_at, distance_m, moving_sec, verified, provenance, disposition, source_label, compete_key, best_efforts
  on public.activities
  for each row execute function private.capture_record_attempt();

-- Recompute personal_record_attempts for existing activities using updated rules.
update public.activities
set distance_m = distance_m
where sport in ('running', 'cycling') and distance_m >= 1000 and moving_sec > 0;
