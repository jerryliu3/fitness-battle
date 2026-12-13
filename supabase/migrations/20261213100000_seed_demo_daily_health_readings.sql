-- Ensure all seeded demo accounts have 60 days of daily_health_readings and current-day
-- sleep/readiness records so Home health cards populate consistently on initial resets
-- and multi-day local dev runs. Idempotent and additive only.

do $$
declare
  v_today date := (clock_timestamp() at time zone 'America/New_York')::date;
  v_today_tag text := to_char(v_today, 'YYYYMMDD');
  v_user record;
  v_d integer;
  v_athlete uuid;
  v_n integer;
begin
  -- Core demo accounts (test, alice, bob, carla, dana, elena, marcus, priya)
  for v_user in
    select *
    from (
      values
        ('00000000-0000-4000-8000-000000000001'::uuid, 'whoop'::public.fitness_provider, 8600, 50, 58, 90, 480, 95, 90, 110, 255, 25, 'whoop', 88, true),
        ('11111111-1111-4111-8111-111111111111'::uuid, 'whoop'::public.fitness_provider, 8450, 51, 56, 88, 465, 94, 85, 105, 250, 25, 'whoop', 86, true),
        ('22222222-2222-4222-8222-222222222222'::uuid, 'whoop'::public.fitness_provider, 7800, 55, 48, 82, 440, 91, 74, 90, 246, 30, 'garmin', 79, true),
        ('33333333-3333-4333-8333-333333333333'::uuid, 'whoop'::public.fitness_provider, 9100, 49, 64, 92, 485, 96, 95, 115, 255, 20, 'oura', 92, true),
        ('44444444-4444-4444-8444-444444444444'::uuid, 'whoop'::public.fitness_provider, 7400, 56, 46, null::integer, null::integer, null::integer, null::integer, null::integer, null::integer, null::integer, null::text, null::integer, false),
        ('55555555-5555-4555-8555-555555555555'::uuid, 'whoop'::public.fitness_provider, 8200, 53, 52, null::integer, null::integer, null::integer, null::integer, null::integer, null::integer, null::integer, null::text, null::integer, false),
        ('66666666-6666-4666-8666-666666666666'::uuid, 'whoop'::public.fitness_provider, 8900, 52, 54, null::integer, null::integer, null::integer, null::integer, null::integer, null::integer, null::integer, null::text, null::integer, false),
        ('77777777-7777-4777-8777-777777777777'::uuid, 'whoop'::public.fitness_provider, 7950, 54, 50, null::integer, null::integer, null::integer, null::integer, null::integer, null::integer, null::integer, null::text, null::integer, false)
    ) as t(uid, provider, base_steps, base_rhr, base_hrv, sleep_score, duration_min, efficiency, deep_min, rem_min, light_min, awake_min, sleep_source, readiness_score, seed_recovery)
  loop
    if not exists (select 1 from public.profiles where id = v_user.uid) then
      continue;
    end if;

    for v_d in 0..59 loop
      insert into public.daily_health_readings (user_id, provider, day, steps, resting_hr, hrv)
      values (
        v_user.uid,
        v_user.provider,
        v_today - v_d,
        v_user.base_steps + ((v_d * 419) % 3400) - 600,
        v_user.base_rhr + (v_d % 4),
        v_user.base_hrv + ((v_d * 7) % 16) - 6
      )
      on conflict (user_id, provider, day) do nothing;
    end loop;

    if v_user.seed_recovery then
      insert into public.sleep_nights (
        user_id, night_id, day, score, duration_min, efficiency, deep_min, rem_min, light_min, awake_min, source, verified
      ) values (
        v_user.uid,
        'slp-demo-' || replace(v_user.uid::text, '-', '') || '-' || v_today_tag,
        v_today,
        v_user.sleep_score,
        v_user.duration_min,
        v_user.efficiency,
        v_user.deep_min,
        v_user.rem_min,
        v_user.light_min,
        v_user.awake_min,
        v_user.sleep_source,
        true
      )
      on conflict (user_id, night_id) do nothing;

      insert into public.readiness_marks (user_id, provider, external_id, day, score)
      values (
        v_user.uid,
        v_user.sleep_source::public.fitness_provider,
        'readiness-demo-' || v_today_tag,
        v_today,
        v_user.readiness_score
      )
      on conflict (user_id, provider, external_id) do nothing;
    end if;
  end loop;

  -- Alice field cohort fixtures if present in DB
  for v_n in 1..6 loop
    v_athlete := ('a11ce000-0000-4000-8000-' || lpad(v_n::text, 12, '0'))::uuid;
    if not exists (select 1 from public.profiles where id = v_athlete) then
      continue;
    end if;

    for v_d in 0..59 loop
      insert into public.daily_health_readings (user_id, provider, day, steps, resting_hr, hrv)
      values (
        v_athlete,
        'mock',
        v_today - v_d,
        7500 + v_n * 410 + (v_d * 397 % 4500),
        51 + v_n + (v_d % 5),
        45 + v_n * 3 + (v_d * 7 % 20)
      )
      on conflict (user_id, provider, day) do nothing;
    end loop;

    insert into public.sleep_nights (
      user_id, night_id, day, score, duration_min, efficiency, deep_min, rem_min, light_min, awake_min, source, verified
    ) values (
      v_athlete,
      'seeded-sleep-' || v_today_tag,
      v_today,
      78 + v_n % 15,
      420 + v_n % 60,
      90 + v_n % 7,
      75,
      95,
      250,
      20,
      'manual',
      false
    )
    on conflict (user_id, night_id) do nothing;
  end loop;
end;
$$;
