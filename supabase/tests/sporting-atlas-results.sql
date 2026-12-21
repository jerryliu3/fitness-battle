begin;

do $$
declare
  athlete uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  wave timestamptz := date_trunc('minute', now()) - interval '43 days 12 hours';
  close timestamptz := wave + interval '7 days';
  archive jsonb;
begin
  if has_function_privilege('anon', 'public.sporting_atlas_results()', 'execute') then
    raise exception 'Atlas is callable without authentication';
  end if;

  insert into auth.users(id, email) values (athlete, athlete || '@test.invalid'), (other, other || '@test.invalid');
  insert into public.profiles(id, display_name) values (athlete, 'Atlas runner'), (other, 'Other runner') on conflict do nothing;
  insert into public.week_fields(sport, wave_start, week_end, member_ids)
    values ('running', wave, close, array[athlete]);
  insert into public.weekly_race_routes(wave_start, route_id, route_name, coordinates)
    select wave, id, name, coordinates from public.race_routes where id = 'central-park-loop';
  insert into public.period_results(user_id, period_start, period_end, sport, track, place, field_size, distance_m, elo_before, elo_after, settled_at)
    values
      (athlete, wave, close, 'running', 'verified', 1, 2, 8400, 500, 510, close),
      (athlete, wave, close, 'running', 'open', 1, 2, 9200, 500, 510, close),
      (athlete, wave, close, 'walking', 'verified', 1, 2, 15000, 500, 510, close),
      (athlete, wave - interval '7 days', wave, 'cycling', 'verified', 1, 2, 23000, 500, 510, wave),
      (other, wave, close, 'running', 'verified', 2, 2, 1200, 500, 510, close);

  perform set_config('request.jwt.claim.sub', athlete::text, true);
  set local role authenticated;
  archive := public.sporting_atlas_results();
  if jsonb_array_length(archive) <> 2
    or (archive->0->>'distanceM')::numeric is distinct from 8400
    or archive->0->>'city' is distinct from 'New York'
    or archive->0->>'countryCode' is distinct from 'US'
    or jsonb_typeof(archive->0->'coordinate') is distinct from 'array'
    or jsonb_typeof(archive->0->'courseCoordinates') is distinct from 'array'
    or archive->0->'courseCoordinates'->0 is distinct from archive->0->'coordinate'
    or archive->1->>'courseName' is not null
    or archive->1->>'courseCoordinates' is not null
  then
    raise exception 'Unexpected Atlas receipts: %', archive;
  end if;

  perform set_config('request.jwt.claim.sub', other::text, true);
  archive := public.sporting_atlas_results();
  if jsonb_array_length(archive) <> 1 or (archive->0->>'distanceM')::numeric is distinct from 1200 or archive->0->>'courseName' is not null
    or archive->0->>'courseCoordinates' is not null then
    raise exception 'Atlas exposed the wrong athlete or field: %', archive;
  end if;
  reset role;
  if exists(select 1 from public.weekly_race_routes where wave_start = wave - interval '7 days') then
    raise exception 'Atlas read assigned a historical course';
  end if;
end;
$$;

rollback;
